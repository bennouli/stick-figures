/**
 * The sound sets the user has imported (rules K1 to K5). They stay on the device: they are no part of an account, so
 * nothing that happens to one touches them. The built-in set is not among them.
 *
 * In a browser without a usable IndexedDB a set is kept in memory, until the app is closed.
 */

import { createListeners } from '@/lib/listeners'
import { browsersLocks, type Locks, tabLocks } from '@/lib/locks'
import { OPEN_LIMIT } from '@/lib/openIndexedDB'
import { deviceStore } from '@/store/deviceStore'
import { BUILT_IN } from '../builtIn'
import type { SoundSet, SoundSource } from '../model'
import { createSoundDatabase, isNoRoom, type Pcm16, type StoredSet } from './database'

/** The name of the Web Lock that an import holds, and of the channel on which the tabs tell each other of a change. */
const NAME = 'stick-figures.sounds'

/** How much is written in one transaction, in bytes: so much is held in memory at most, and one more sample. */
const BATCH_BYTES = 10_000_000

/**
 * The samples of a set, one at a time: each is asked for when there is room in memory for it. What was given is not
 * written at once, so it must not be changed afterwards.
 */
export type Samples = AsyncIterable<[key: string, data: Pcm16]> | Iterable<[key: string, data: Pcm16]>

/**
 * How adding a set went.
 * - `stored`: it is on the device.
 * - `memory`: the browser offers nothing to store it in. It can be used until the app is closed.
 * - `no-room`: the device has no room for it. Nothing of it was kept (rule K4).
 */
export type Added = 'stored' | 'memory' | 'no-room'

export interface SoundSetStore {
  /** The sets, in the order in which they were added. The same array until one is added or goes. undefined: not read yet. */
  sets(): readonly SoundSet[] | undefined
  /** Calls `listener` whenever `sets()` gives another answer than before. The first call has them read. Gives back what stops that. */
  subscribe(listener: () => void): () => void
  /**
   * Keeps a set, whose id must be new, with the samples that its takes name; any others are left out. It fails when one
   * of those is missing, when `samples` fails, and when `signal` says so. Then nothing of the set is kept (rule K1).
   * One set is added at a time, across all tabs. The signal is looked at between two samples, and once it is this one's turn.
   */
  add(set: SoundSet, samples: Samples, signal?: AbortSignal): Promise<Added>
  /** The set, to be played. undefined: it is not there. */
  open(id: string): Promise<SoundSource | undefined>
  /** Removes a set with its samples. Whoever plays it can read no more of them. */
  remove(id: string): Promise<void>
  /** Settles when the sets have been read as often as was asked for. */
  settled(): Promise<void>
  close(): void
}

interface InMemory extends StoredSet {
  samples: ReadonlyMap<string, Pcm16>
}

const sizeOf = ({ samples }: Pcm16) => samples.byteLength

const sourceOf = (set: SoundSet, read: (key: string) => Promise<Pcm16 | undefined>): SoundSource => ({
  set,
  async sample(key) {
    const data = await read(key)
    if (!data) throw new Error(`The sound set ${set.id} has no sample ${key}`)
    return data
  },
})

/** Hands each sample that the set's takes name to `keep`, once, and gives how many there were. Fails when one is missing. */
async function eachSample(set: SoundSet, samples: Samples, signal: AbortSignal | undefined, keep: (key: string, data: Pcm16) => void | Promise<void>): Promise<number> {
  const missing = new Set(Object.values(set.drums).flatMap(({ layers }) => layers.flatMap(({ takes }) => takes.map(({ sample }) => sample))))
  const count = missing.size
  for await (const [key, data] of samples) {
    signal?.throwIfAborted()
    if (missing.delete(key)) await keep(key, data)
  }
  signal?.throwIfAborted()
  if (missing.size > 0) throw new Error(`The sound set ${set.id} came without ${[...missing].join(', ')}`)
  return count
}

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

  /** Reads the sets anew, after every read that was asked for before. */
  function refresh() {
    others ??= hearOthers(refresh)
    return (lastRead = (lastRead ?? Promise.resolve()).then(read))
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

  async function store(set: SoundSet, samples: Samples, signal: AbortSignal | undefined): Promise<Added> {
    try {
      await database.removeLeftovers()
      let batch = new Map<string, Pcm16>()
      let bytes = 0
      const write = async () => {
        await database.putSamples(set.id, batch)
        batch = new Map()
        bytes = 0
      }
      const count = await eachSample(set, samples, signal, async (key, data) => {
        if (batch.size > 0 && bytes + sizeOf(data) > BATCH_BYTES) await write()
        batch.set(key, data)
        bytes += sizeOf(data)
      })
      if (batch.size > 0) await write()
      signal?.throwIfAborted()
      await database.putSet({ set, added: Date.now() }, count)
      return 'stored'
    } catch (why) {
      // Should this fail too, the next import removes what is left.
      await database.remove(set.id).catch(() => {})
      if (isNoRoom(why)) return 'no-room'
      throw why
    }
  }

  async function keepInMemory(set: SoundSet, samples: Samples, signal: AbortSignal | undefined): Promise<Added> {
    const kept = new Map<string, Pcm16>()
    await eachSample(set, samples, signal, (key, data) => void kept.set(key, data))
    inMemory.set(set.id, { set, added: Date.now(), samples: kept })
    return 'memory'
  }

  return {
    sets: () => shown,
    subscribe(listener) {
      if (!lastRead) void refresh()
      return listeners.add(listener)
    },
    async add(set, samples, signal) {
      const added = await alone(async () => {
        signal?.throwIfAborted()
        const usable = await database.usable()
        // Checked before anything is written: what is removed after a failure is all that is stored under the id.
        if (set.id === BUILT_IN.id || inMemory.has(set.id) || (usable && (await database.set(set.id)))) throw new Error(`There is a sound set ${set.id} already`)
        if (!usable) return keepInMemory(set, samples, signal)
        // The browser is asked to keep the app's data, once for everything the app stores. Nobody waits for its answer (rule K4).
        deviceStore().saved()
        return store(set, samples, signal)
      })
      if (added !== 'no-room') await refresh()
      if (added === 'stored') others?.tell()
      return added
    },
    async open(id) {
      const kept = inMemory.get(id)
      if (kept) return sourceOf(kept.set, async (key) => kept.samples.get(key))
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
