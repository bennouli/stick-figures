/**
 * The sound sets the user has imported (rules K1 to K5). They stay on the device: they are no part of an account, so
 * nothing that happens to one touches them. The built-in set is not among them.
 *
 * In a browser without a usable IndexedDB a set is kept in memory, until the app is closed.
 */

import { createListeners } from '@/lib/listeners'
import { browsersLocks, type Locks, tabLocks } from '@/lib/locks'
import { newId } from '@/lib/newId'
import { OPEN_LIMIT } from '@/lib/openIndexedDB'
import { deviceStore } from '@/store/deviceStore'
import type { SampleData, SoundSet, SoundSource } from '../model'
import { createSoundDatabase, fromStored, isNoRoom, type StoredSample, type StoredSet, toStore, unusedBy } from './database'

/** The name of the Web Lock that an import holds, and of the channel on which the tabs tell each other of a change. */
const NAME = 'stick-figures.sounds'

/** How much is written in one transaction, in bytes: so much is held in memory at most, and one more sample. */
const BATCH_BYTES = 10_000_000

/** Takes one sample of a set that is being made. Whoever waits for it before making the next one never has them all in memory. */
export type Keep = (key: string, data: SampleData) => Promise<void>

/** Makes a set: hands each of its samples to `keep`, and gives the set they belong to. */
export type Make = (keep: Keep) => Promise<Omit<SoundSet, 'id'>>

/**
 * How adding a set went.
 * - `stored`: it is on the device.
 * - `memory`: the browser offers nothing to store it in. It can be used until the app is closed.
 * - `no-room`: the device has no room for it. Nothing of it was kept (rule K4).
 */
export type Added = { ended: 'stored' | 'memory'; set: SoundSet } | { ended: 'no-room' }

export interface SoundSetStore {
  /** The sets, in the order in which they were added. The same array until one is added or goes. undefined: not read yet. */
  sets(): readonly SoundSet[] | undefined
  /** Calls `listener` whenever `sets()` gives another answer than before. The first call has them read. Gives back what stops that. */
  subscribe(listener: () => void): () => void
  /**
   * Keeps the set that `make` makes, under an id of its own. Samples that its takes do not name are left out. It fails
   * when one that they name is missing, when `make` fails, and when `signal` says so. Then nothing of the set is kept
   * (rule K1). One set is made at a time, across all tabs. The signal is looked at with every sample and at the end; what
   * takes long in `make` has to look at it too.
   */
  add(make: Make, signal?: AbortSignal): Promise<Added>
  /** The set, to be played. undefined: it is not there. */
  open(id: string): Promise<SoundSource | undefined>
  /** Removes a set with its samples. Whoever plays it can read no more of them. */
  remove(id: string): Promise<void>
  /** Settles when the sets have been read as often as was asked for. */
  settled(): Promise<void>
  close(): void
}

interface InMemory {
  set: SoundSet
  samples: ReadonlyMap<string, StoredSample>
}

const sourceOf = (set: SoundSet, read: (key: string) => Promise<StoredSample | undefined>): SoundSource => ({
  set,
  async sample(key) {
    const data = await read(key)
    if (!data) throw new Error(`The sound set ${set.name} has no sample ${key}`)
    return fromStored(data)
  },
})

/**
 * Fails when `signal` says so before it has begun: whoever waits for another tab's import can cancel at once. What has
 * begun ends by itself, once it has cleaned up. Otherwise it never settles.
 */
const cancelledBefore = (hasBegun: () => boolean, signal: AbortSignal | undefined) =>
  new Promise<never>((_, reject) => {
    signal?.addEventListener('abort', () => !hasBegun() && reject(signal.reason), { once: true })
  })

/** Another tab says that something changed, or this one is shown again after it was asleep and may not have heard. */
function hearOthers(changed: () => void) {
  const channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(NAME)
  if (channel) channel.onmessage = changed
  const whenVisible = () => {
    if (document.visibilityState === 'visible') changed()
  }
  const whenRestored = ({ persisted }: PageTransitionEvent) => {
    if (persisted) changed()
  }
  document.addEventListener('visibilitychange', whenVisible)
  window.addEventListener('pageshow', whenRestored)
  return {
    tell: () => channel?.postMessage(null),
    close() {
      document.removeEventListener('visibilitychange', whenVisible)
      window.removeEventListener('pageshow', whenRestored)
      channel?.close()
    },
  }
}

/** The sound sets of one tab. Nothing is asked of the browser before something is asked of them. */
export function createSoundSetStore({ openLimit = OPEN_LIMIT, locks }: { openLimit?: number; locks?: Locks } = {}): SoundSetStore {
  const database = createSoundDatabase(openLimit)
  const inMemory = new Map<string, InMemory>()
  const listeners = createListeners()
  const own = tabLocks()
  let stored: StoredSet[] = []
  let shown: readonly SoundSet[] | undefined
  let lastRead: Promise<void> | undefined
  let others: ReturnType<typeof hearOthers> | undefined

  async function read() {
    try {
      const known = new Map(stored.map((each) => [each.set.id, each]))
      stored = (await database.sets()).map((each) => {
        const before = known.get(each.set.id)
        // A set never changes once it is stored, so what shows it is not drawn again.
        return before?.added === each.added ? before : each
      })
    } catch {
      // What was known stays: the next read may work.
    }
    const next = [...stored, ...inMemory.values()].map(({ set }) => set)
    if (shown?.length === next.length && next.every((set, index) => set === shown?.[index])) return
    shown = next
    listeners.tell()
  }

  /** Reads the sets anew, after every read that was asked for before. The first one is followed by the cleaning up. */
  function refresh() {
    others ??= hearOthers(refresh)
    const isFirst = !lastRead
    lastRead = (lastRead ?? Promise.resolve()).then(read)
    if (isFirst) void lastRead.then(cleanUp)
    return lastRead
  }

  /**
   * Removes what imports have left that were cut off, as by closing the tab: nobody sees it, but it takes room. Not while
   * a set is being added, whose samples look the same. Where the tabs cannot wait for one another it is left to the next
   * import. Nobody waits for it.
   */
  async function cleanUp() {
    try {
      await (locks ?? browsersLocks())?.request(NAME, () => database.removeLeftovers())
    } catch {
      // The next import tries again.
    }
  }

  /**
   * Carries `run` out while no other tab adds a set. A browser that refuses its lock is like one that has none: the tab's
   * own is taken. Then another tab's import can take this one's samples for leftovers, which `putSet` notices.
   */
  async function alone<T>(run: () => Promise<T>): Promise<T> {
    let begun = false
    const once = () => {
      begun = true
      return run()
    }
    try {
      return await (locks ?? browsersLocks() ?? own).request(NAME, once)
    } catch (why) {
      if (begun) throw why
      return own.request(NAME, once)
    }
  }

  async function store(id: string, make: Make, signal: AbortSignal | undefined): Promise<Added> {
    let batch = new Map<string, StoredSample>()
    let bytes = 0
    /** Why a sample could not be stored. `make` may say something else about it, or nothing: then `putSet` misses the sample. */
    let failed: unknown
    async function write() {
      const full = batch
      batch = new Map()
      bytes = 0
      try {
        if (full.size > 0) await database.putSamples(id, full)
      } catch (why) {
        failed ??= why
        throw why
      }
    }
    try {
      await database.removeLeftovers()
      const made = await make(async (key, data) => {
        signal?.throwIfAborted()
        const sample = toStore(data)
        if (bytes + sample.bytes.byteLength > BATCH_BYTES) await write()
        batch.set(key, sample)
        bytes += sample.bytes.byteLength
      })
      signal?.throwIfAborted()
      await write()
      signal?.throwIfAborted()
      const set = { ...made, id }
      await database.putSet(set)
      return { ended: 'stored', set }
    } catch (why) {
      // Should this fail too, what is left is removed later, as after an import that was cut off.
      await database.remove(id).catch(() => {})
      if (isNoRoom(failed ?? why)) return { ended: 'no-room' }
      throw why
    }
  }

  async function keepInMemory(id: string, make: Make, signal: AbortSignal | undefined): Promise<Added> {
    const samples = new Map<string, StoredSample>()
    const made = await make(async (key, data) => {
      signal?.throwIfAborted()
      samples.set(key, toStore(data))
    })
    signal?.throwIfAborted()
    const set = { ...made, id }
    for (const key of unusedBy(set, samples.keys())) samples.delete(key)
    inMemory.set(id, { set, samples })
    return { ended: 'memory', set }
  }

  return {
    sets: () => shown,
    subscribe(listener) {
      if (!lastRead) void refresh()
      return listeners.add(listener)
    },
    async add(make, signal) {
      signal?.throwIfAborted()
      const id = newId('sounds')
      let begun = false
      const adding = alone(async () => {
        signal?.throwIfAborted()
        begun = true
        if (!(await database.usable())) return keepInMemory(id, make, signal)
        // The browser is asked to keep the app's data, once for everything the app stores. Nobody waits for its answer (rule K4).
        deviceStore().saved()
        return store(id, make, signal)
      })
      const added = await Promise.race([adding, cancelledBefore(() => begun, signal)])
      if (added.ended !== 'no-room') await refresh()
      if (added.ended === 'stored') others?.tell()
      return added
    },
    async open(id) {
      const kept = inMemory.get(id)
      if (kept) {
        return sourceOf(kept.set, async (key) => {
          const sample = kept.samples.get(key)
          // Decoding takes a sound file's bytes away from whoever has them.
          return sample && { ...sample, bytes: sample.bytes.slice(0) }
        })
      }
      const found = (await database.usable()) ? await database.set(id) : undefined
      return found && sourceOf(found.set, (key) => database.sample(id, key))
    },
    async remove(id) {
      if (!inMemory.delete(id)) await database.remove(id)
      await refresh()
      others?.tell()
    },
    settled: async () => lastRead,
    close() {
      others?.close()
      database.close()
    },
  }
}

let app = createSoundSetStore()

/** The app's sound sets. There is one store for the whole tab. */
export const soundSetStore = (): SoundSetStore => app

/** Puts another store in the app's place, and closes the one that was there. A test starts on a store of its own this way. */
export function replaceSoundSetStore(store: SoundSetStore) {
  app.close()
  app = store
}
