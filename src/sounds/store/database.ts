/**
 * The IndexedDB database of the imported sound sets (rule K1). It is one of its own: the app's store reads all of its
 * records at once, syncs them, and removes them with an account's data, and none of that may happen to samples.
 *
 * - `sets` holds a `StoredSet` each, under the set's id. It is written last, so a set that is here is complete.
 * - `samples` holds the samples, each under its set's id and its key. Those without a set are leftovers.
 */

import { openIndexedDB } from '@/lib/openIndexedDB'
import type { SampleData, SoundSet } from '../model'

const NAME = 'stick-figures.sounds'
const VERSION = 1
const SETS = 'sets'
const SAMPLES = 'samples'

export interface StoredSet {
  set: SoundSet
  /** When it was added, by the device's clock, and always later than the sets before it. */
  added: number
}

/** A sample as it is stored: its bytes are an ArrayBuffer, since browsers have lost what was stored as a blob. */
export type StoredSample = { kind: 'encoded'; bytes: ArrayBuffer } | { kind: 'pcm16'; rate: number; channels: 1 | 2; bytes: ArrayBuffer }

/** The sample with a copy of its own bytes and nothing else, also when it is a view of something larger. */
export const toStore = (data: SampleData): StoredSample =>
  data.kind === 'encoded' ? { kind: 'encoded', bytes: data.bytes.slice(0) } : { kind: 'pcm16', rate: data.rate, channels: data.channels, bytes: data.samples.slice().buffer }

export const fromStored = (stored: StoredSample): SampleData =>
  stored.kind === 'encoded' ? stored : { kind: 'pcm16', rate: stored.rate, channels: stored.channels, samples: new Int16Array(stored.bytes) }

/** The keys of the samples that a set's takes name. */
const keysOf = (set: SoundSet) => new Set(Object.values(set.drums).flatMap(({ layers }) => layers.flatMap(({ takes }) => takes.map(({ sample }) => sample))))

/** Which of the samples `there` the set does not use. Fails when one that it uses is not there. */
export function unusedBy(set: SoundSet, there: Iterable<string>): string[] {
  const used = keysOf(set)
  const unused = [...there].filter((key) => !used.delete(key))
  if (used.size > 0) throw new Error(`The sound set ${set.name} came without ${[...used].join(', ')}`)
  return unused
}

type SampleKey = [id: string, key: string]
const samplesOf = (id: string) => IDBKeyRange.bound([id], [id, []])

interface Stores {
  sets: IDBObjectStore
  samples: IDBObjectStore
  /** Goes on once `request` has its result. What `go` throws ends the transaction, which then stores nothing and fails with it. */
  after<T>(request: IDBRequest<T>, go: (result: T) => void): void
}

/** One transaction. `ask` makes its requests, and gives what reads the answer from them once all of it is stored. */
function transact<T>(db: IDBDatabase, mode: IDBTransactionMode, ask: (stores: Stores) => () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([SETS, SAMPLES], mode)
    transaction.onabort = () => reject(transaction.error)
    const orAbort = (work: () => void) => {
      try {
        work()
      } catch (why) {
        reject(why)
        transaction.abort()
      }
    }
    orAbort(() => {
      const after: Stores['after'] = (request, go) => (request.onsuccess = () => orAbort(() => go(request.result)))
      const answer = ask({ sets: transaction.objectStore(SETS), samples: transaction.objectStore(SAMPLES), after })
      transaction.oncomplete = () => resolve(answer())
    })
  })
}

/** Whether the browser refused to store something because there is no room for it. */
export const isNoRoom = (why: unknown) => (why as { name?: unknown } | null | undefined)?.name === 'QuotaExceededError'

export interface SoundDatabase {
  /** Whether the browser lets the app open the database. */
  usable(): Promise<boolean>
  /** The complete sets, in the order in which they were added. */
  sets(): Promise<StoredSet[]>
  set(id: string): Promise<StoredSet | undefined>
  sample(id: string, key: string): Promise<StoredSample | undefined>
  /** Stores samples of a set, in one transaction. */
  putSamples(id: string, samples: ReadonlyMap<string, StoredSample>): Promise<void>
  /** Stores a set whose samples are stored, and removes those that it does not use. Fails when one that it uses is not there. */
  putSet(set: SoundSet): Promise<void>
  /** Removes a set and its samples, also when only samples are there. */
  remove(id: string): Promise<void>
  /** Removes the samples that belong to no set. */
  removeLeftovers(): Promise<void>
  close(): void
}

/** The database of the sound sets. It is opened when it is first needed, within `openLimit` ms. */
export function createSoundDatabase(openLimit: number): SoundDatabase {
  let opening: Promise<IDBDatabase> | undefined
  let closed = false
  /** Whether it could be opened once. A browser that did not let the app do so at first is not asked again on this visit: it may take `openLimit` to say nothing. */
  let wasOpen = false

  function letGo() {
    // Transactions that are going on are still carried out.
    void opening?.then(
      (db) => db.close(),
      () => {},
    )
    opening = undefined
  }

  function connected() {
    if (closed) return Promise.reject(new Error('The sound sets are closed'))
    if (opening) return opening
    const mine = openIndexedDB({
      name: NAME,
      version: VERSION,
      create: (db) => {
        db.createObjectStore(SETS, { keyPath: 'set.id' })
        db.createObjectStore(SAMPLES)
      },
      limit: openLimit,
      whenNewer: letGo,
    })
    opening = mine
    mine.then(
      () => (wasOpen = true),
      () => {
        // Whoever needs it next tries again.
        if (wasOpen && opening === mine) opening = undefined
      },
    )
    return mine
  }

  /**
   * One transaction, made once more over a new connection when it fails: browsers drop the connection of an app in the
   * background. Everything below can be done twice with the same result.
   */
  async function run<T>(mode: IDBTransactionMode, ask: (stores: Stores) => () => T): Promise<T> {
    const connection = connected()
    const db = await connection
    try {
      return await transact(db, mode, ask)
    } catch {
      if (opening === connection) letGo()
      return transact(await connected(), mode, ask)
    }
  }

  return {
    usable: () =>
      connected().then(
        () => true,
        () => false,
      ),
    sets: () =>
      run('readonly', ({ sets }) => {
        const all: IDBRequest<StoredSet[]> = sets.getAll()
        return () => all.result.sort((a, b) => a.added - b.added)
      }),
    set: (id) =>
      run('readonly', ({ sets }) => {
        const one: IDBRequest<StoredSet | undefined> = sets.get(id)
        return () => one.result
      }),
    sample: (id, key) =>
      run('readonly', ({ samples }) => {
        const one: IDBRequest<StoredSample | undefined> = samples.get([id, key])
        return () => one.result
      }),
    putSamples: (id, given) =>
      run('readwrite', ({ samples }) => {
        for (const [key, sample] of given) samples.put(sample, [id, key])
        return () => {}
      }),
    putSet: (set) =>
      run('readwrite', ({ sets, samples, after }) => {
        const others: IDBRequest<StoredSet[]> = sets.getAll()
        // The later request: when it has its result, the one before it has too.
        after(samples.getAllKeys(samplesOf(set.id)), (keys) => {
          for (const key of unusedBy(set, (keys as SampleKey[]).map(([, name]) => name))) samples.delete([set.id, key])
          const added = Math.max(Date.now(), ...others.result.map((other) => other.added + 1))
          sets.put({ set, added } satisfies StoredSet)
        })
        return () => {}
      }),
    remove: (id) =>
      run('readwrite', ({ sets, samples }) => {
        sets.delete(id)
        samples.delete(samplesOf(id))
        return () => {}
      }),
    removeLeftovers: () =>
      run('readwrite', ({ sets, samples, after }) => {
        const complete = sets.getAllKeys()
        // The later request: when it has its result, the one before it has too.
        after(samples.getAllKeys(), (keys) => {
          const left = new Set((keys as SampleKey[]).map(([id]) => id))
          for (const id of complete.result) left.delete(String(id))
          for (const id of left) samples.delete(samplesOf(id))
        })
        return () => {}
      }),
    close() {
      closed = true
      letGo()
    },
  }
}
