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

/** What an import gives of a sample. */
export type Pcm16 = Extract<SampleData, { kind: 'pcm16' }>

export interface StoredSet {
  set: SoundSet
  /** When it was added, by the device's clock. */
  added: number
}

/** A sample as it is stored: its bytes are an ArrayBuffer, since browsers have lost what was stored as a blob. */
interface StoredSample {
  rate: number
  channels: 1 | 2
  bytes: ArrayBuffer
}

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
  sample(id: string, key: string): Promise<Pcm16 | undefined>
  /** Stores samples of a set, in one transaction. */
  putSamples(id: string, samples: ReadonlyMap<string, Pcm16>): Promise<void>
  /** Stores a set whose samples are stored. Fails when there are not `count` of them. */
  putSet(stored: StoredSet, count: number): Promise<void>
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
    // Whoever needs it next tries again.
    mine.catch(() => {
      if (opening === mine) opening = undefined
    })
    return mine
  }

  /**
   * One transaction, made once more over a new connection when it fails: browsers drop the connection of an app in the
   * background. Everything below can be done twice with the same result. No room stays no room.
   */
  async function run<T>(mode: IDBTransactionMode, ask: (stores: Stores) => () => T): Promise<T> {
    const connection = connected()
    const db = await connection
    try {
      return await transact(db, mode, ask)
    } catch (why) {
      if (isNoRoom(why)) throw why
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
        return () => one.result && { kind: 'pcm16', rate: one.result.rate, channels: one.result.channels, samples: new Int16Array(one.result.bytes) }
      }),
    putSamples: (id, given) =>
      run('readwrite', ({ samples }) => {
        // The copy has the sample's own bytes and nothing else, also when it is a view of something larger.
        for (const [key, { rate, channels, samples: values }] of given) samples.put({ rate, channels, bytes: values.slice().buffer } satisfies StoredSample, [id, key])
        return () => {}
      }),
    putSet: (stored, count) =>
      run('readwrite', ({ sets, samples, after }) => {
        after(samples.count(samplesOf(stored.set.id)), (there) => {
          if (there !== count) throw new Error(`Of ${count} samples ${there} are stored`)
          sets.put(stored)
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
          const left = new Set((keys as [id: string, key: string][]).map(([id]) => id))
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
