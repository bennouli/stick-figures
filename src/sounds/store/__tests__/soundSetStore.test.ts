import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { tabLocks } from '@/lib/locks'
import { imported, importedSet, itsSamples, keysIn, leaveSample, making, pcm, type Sample } from '@/test/importedSets'
import { inIndexedDB } from '@/test/tabs'
import { startChoosing } from '../../choose'
import { samplesToDecode } from '../../toDecode'
import { createSoundSetStore, type Keep, soundSetStore, type SoundSetStore } from '../soundSetStore'
import { useSoundSets } from '../useSoundSets'

const opened = new Set<SoundSetStore>()
/** Another tab of the same browser, or the app started again. */
function newTab(options?: Parameters<typeof createSoundSetStore>[0]) {
  const tab = createSoundSetStore(options)
  opened.add(tab)
  return tab
}
afterEach(() => {
  for (const tab of opened) tab.close()
  opened.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** The names of the sets that a tab shows once it has read them. */
async function namesIn(tab: SoundSetStore) {
  const stop = tab.subscribe(() => {})
  await tab.settled()
  stop()
  return tab.sets()?.map(({ name }) => name)
}

const noRoom = () => new DOMException('No room', 'QuotaExceededError')
/** From the `nth` time on something is put into the database, `refuse` is asked instead. */
function refusePutsFrom(nth: number, refuse: (store: IDBObjectStore) => void) {
  const put = IDBObjectStore.prototype.put
  let times = 0
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...given) {
    times += 1
    const request = put.apply(this, given)
    if (times >= nth) refuse(this)
    return request
  })
}

const BIG = 5_500_000
/** A sample of 5.5 MB, two of which are more than is written at once. */
const big = () => ({ ...pcm(), samples: new Int16Array(BIG / 2) })

describe('a sound set that is added', () => {
  test('is on the device with its samples, also when the app is started again (rule K1)', async () => {
    const added = await soundSetStore().add(making('Studio'))
    if (added.ended !== 'stored') throw new Error(added.ended)
    expect(added.set).toEqual({ ...importedSet('Studio'), id: added.set.id })

    const later = newTab()
    expect(await namesIn(later)).toEqual(['Studio'])
    const source = await later.open(added.set.id)
    expect(source?.set).toEqual(added.set)
    for (const [key, data] of itsSamples()) expect(await source?.sample(key)).toEqual(data)
  })

  test('can have sound files for samples, as the built-in one does', async () => {
    const bytes = Uint8Array.from([1, 2, 3]).buffer
    const samples = itsSamples().map(([key]): Sample => [key, { kind: 'encoded', bytes }])
    const added = await soundSetStore().add(making('a', samples))
    if (added.ended === 'no-room') throw new Error(added.ended)
    expect(await (await soundSetStore().open(added.set.id))?.sample('snare-1-1')).toEqual({ kind: 'encoded', bytes })
  })

  test('plays as the built-in one does: its samples are chosen by stroke and read by their keys', async () => {
    const { id } = await imported('a')
    const source = (await soundSetStore().open(id))!
    const strokes = [
      { drum: 'kick', velocity: 90 },
      { drum: 'kick', velocity: 90 },
      { drum: 'snare', velocity: 40 },
    ] as const
    const toDecode = samplesToDecode(source.set, strokes, 44100)
    expect(toDecode.toSorted()).toEqual(['kick-1-1', 'kick-1-2', 'snare-1-1'])
    const choose = startChoosing(source.set)
    for (const { drum, velocity } of strokes) await expect(source.sample(choose(drum, velocity)!.sample)).resolves.toMatchObject({ kind: 'pcm16', rate: 44100 })
    await expect(source.sample('cowbell')).rejects.toThrow()
  })

  test('is in a database of its own: the app’s store has nothing of it (rule K1)', async () => {
    const before = await inIndexedDB()
    await imported('a')
    expect(await inIndexedDB()).toEqual(before)
    expect((await indexedDB.databases()).map(({ name }) => name).toSorted()).toEqual(['stick-figures', 'stick-figures.sounds'])
  })

  test('is listed after those that were added before it, also when the clock was set back', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(2000)
    await imported('z')
    clock.mockReturnValue(1000)
    await imported('a')
    expect(await namesIn(newTab())).toEqual(['z', 'a'])
  })

  test('is stored in parts, each sample asked for only when there is room for it, and listed once it is complete (rule K1)', async () => {
    const seen: unknown[] = []
    async function* samples(): AsyncGenerator<Sample> {
      yield ['kick-1-1', big()]
      yield ['kick-1-2', big()]
      seen.push(await keysIn('samples'), await keysIn('sets'), await namesIn(newTab()))
      yield ['snare-1-1', big()]
    }
    await soundSetStore().add(making('a', samples()))
    expect(seen).toEqual([[[expect.any(String), 'kick-1-1']], [], []])
    expect(await keysIn('samples')).toHaveLength(3)
    expect(await namesIn(newTab())).toEqual(['a'])
  })

  test('has only the samples its takes name, and of each only its own bytes as they were when it was handed over', async () => {
    const shared = Int16Array.from([9, 9, 1, -1, 32767, 9])
    const added = await soundSetStore().add(async (keep) => {
      await keep('kick-1-1', { ...pcm(), samples: shared.subarray(2, 5) })
      shared.fill(0)
      await keep('unused', pcm(1))
      for (const sample of itsSamples().slice(1)) await keep(...sample)
      return importedSet('a')
    })
    if (added.ended === 'no-room') throw new Error(added.ended)
    expect((await keysIn('samples')).map(([, key]) => key)).toEqual(['kick-1-1', 'kick-1-2', 'snare-1-1'])
    const read = await (await soundSetStore().open(added.set.id))!.sample('kick-1-1')
    expect(read).toEqual(pcm(1, -1, 32767))
    expect(read.kind === 'pcm16' && read.samples.buffer.byteLength).toBe(6)
  })
})

describe('an import that does not get to its end', () => {
  test.each<[string, () => Generator<Sample>]>([
    [
      'fails',
      function* () {
        yield ['kick-1-1', big()]
        yield ['kick-1-2', big()]
        throw new Error('Broken file')
      },
    ],
    [
      'lacks a sample',
      function* () {
        yield ['kick-1-1', big()]
        yield ['kick-1-2', big()]
      },
    ],
  ])('leaves nothing behind when it %s (rule K1)', async (_, samples) => {
    await expect(soundSetStore().add(making('a', samples()))).rejects.toThrow(/Broken file|snare-1-1/)
    expect(await keysIn('samples')).toEqual([])
    expect(await namesIn(newTab())).toEqual([])
  })

  test('can be cancelled at once while another tab adds one (rule I8)', async () => {
    const locks = tabLocks()
    const cancelling = new AbortController()
    let finish: (() => void) | undefined
    const others = newTab({ locks }).add(async (keep) => {
      await new Promise<void>((resolve) => void (finish = resolve))
      return making('theirs')(keep)
    })
    const make = vi.fn(making('ours'))
    const adding = newTab({ locks }).add(make, cancelling.signal)
    cancelling.abort()
    await expect(adding).rejects.toMatchObject({ name: 'AbortError' })

    await vi.waitFor(() => expect(finish).toBeDefined())
    finish!()
    expect((await others).ended).toBe('stored')
    expect(make).not.toHaveBeenCalled()
    expect(await namesIn(newTab())).toEqual(['theirs'])
  })

  test('leaves nothing behind when it is cancelled (rule K1)', async () => {
    const cancelling = new AbortController()
    function* samples(): Generator<Sample> {
      yield ['kick-1-1', big()]
      yield ['kick-1-2', big()]
      cancelling.abort()
      yield ['snare-1-1', pcm(1)]
    }
    await expect(soundSetStore().add(making('a', samples()), cancelling.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(await keysIn('samples')).toEqual([])
    expect(await keysIn('sets')).toEqual([])
  })

  test('leaves what it could not remove to the next import, which removes it first and nothing else (rule K1)', async () => {
    const a = await imported('a')
    await leaveSample('cut-off', 'kick-1-1')
    await leaveSample('cut-off', 'kick-1-2')
    await leaveSample('another', 'kick-1-1')
    let atStart: unknown
    async function* samples(): AsyncGenerator<Sample> {
      atStart = await keysIn('samples')
      yield* itsSamples()
    }
    await soundSetStore().add(making('b', samples()))
    expect(atStart).toEqual(itsSamples().map(([key]) => [a.id, key]))
    expect(await keysIn('samples')).toHaveLength(6)
  })

  test('leaves nothing for long when it is cut off: the next tab that reads the sets removes it (rule K1)', async () => {
    const a = await imported('a')
    await leaveSample('cut-off', 'kick-1-1')
    expect(await namesIn(newTab({ locks: tabLocks() }))).toEqual(['a'])
    await waitFor(async () => expect(await keysIn('samples')).toEqual(itsSamples().map(([key]) => [a.id, key])))
  })

  test('is removed also when the first to read the sets is not a list of them (rule K1)', async () => {
    const a = await imported('a')
    await leaveSample('cut-off', 'kick-1-1')
    await newTab({ locks: tabLocks() }).remove(a.id)
    await waitFor(async () => expect(await keysIn('samples')).toEqual([]))
  })

  test('is not taken for one by a tab that is opened meanwhile, which shows the others at once (rule K1)', async () => {
    const locks = tabLocks()
    await imported('a')
    async function* samples(): AsyncGenerator<Sample> {
      yield ['kick-1-1', big()]
      yield ['kick-1-2', big()]
      expect(await namesIn(newTab({ locks }))).toEqual(['a'])
      // As long as the other one needs when it does not wait.
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(await keysIn('samples')).toHaveLength(4)
      yield ['snare-1-1', pcm(1)]
    }
    expect(await newTab({ locks }).add(making('b', samples()))).toMatchObject({ ended: 'stored' })
    expect(await keysIn('samples')).toHaveLength(6)
  })

  test('is left to the next import where the tabs cannot wait for one another (rule K1)', async () => {
    await imported('a')
    await leaveSample('cut-off', 'kick-1-1')
    const refusing = { request: () => Promise.reject(new DOMException('No locks here', 'SecurityError')) }
    for (const tab of [newTab(), newTab({ locks: refusing })]) expect(await namesIn(tab)).toEqual(['a'])
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(await keysIn('samples')).toHaveLength(4)
  })

  test('is not taken for one by another tab’s import, which waits for it (rule K1)', async () => {
    const locks = tabLocks()
    const [here, there] = [newTab({ locks }), newTab({ locks })]
    let other: Promise<unknown> | undefined
    async function* samples(): AsyncGenerator<Sample> {
      yield ['kick-1-1', big()]
      yield ['kick-1-2', big()]
      other = imported('b', there)
      // As long as the other one needs when it does not wait.
      await new Promise((resolve) => setTimeout(resolve, 50))
      yield ['snare-1-1', pcm(1)]
    }
    expect(await here.add(making('a', samples()))).toMatchObject({ ended: 'stored' })
    await other
    expect(await namesIn(newTab())).toEqual(['a', 'b'])
    expect(await keysIn('samples')).toHaveLength(6)
  })

  test('is not stored as complete when another tab took its samples for leftovers, in a browser without Web Locks (rule K1)', async () => {
    async function* samples(): AsyncGenerator<Sample> {
      yield ['kick-1-1', big()]
      yield ['kick-1-2', big()]
      await imported('b', newTab())
      yield ['snare-1-1', pcm(1)]
    }
    await expect(newTab().add(making('a', samples()))).rejects.toThrow()
    expect(await namesIn(newTab())).toEqual(['b'])
    expect(await keysIn('samples')).toHaveLength(3)
  })

  test('goes on without the browser’s lock when that is refused, and has the set made once', async () => {
    const refusing = { request: () => Promise.reject(new DOMException('No locks here', 'SecurityError')) }
    expect(await newTab({ locks: refusing }).add(making('a'))).toMatchObject({ ended: 'stored' })
    // An error of the import's own is not one of the lock.
    const make = vi.fn(() => Promise.reject(new Error('Broken file')))
    await expect(newTab({ locks: tabLocks() }).add(make)).rejects.toThrow('Broken file')
    expect(make).toHaveBeenCalledTimes(1)
  })
})

describe('a device without room', () => {
  test.each<[string, number, (store: IDBObjectStore) => void]>([
    [
      'a sample is put',
      2,
      () => {
        throw noRoom()
      },
    ],
    [
      'the set’s record is put',
      4,
      () => {
        throw noRoom()
      },
    ],
    [
      'what was put is to be stored',
      2,
      (store) => {
        store.transaction.abort()
        Object.assign(store.transaction, { error: noRoom() })
      },
    ],
  ])('is told when %s, and nothing is left behind (rule K4)', async (_, nth, refuse) => {
    await imported('a')
    refusePutsFrom(nth, refuse)
    const samples: Sample[] = [
      ['kick-1-1', big()],
      ['kick-1-2', big()],
      ['snare-1-1', big()],
    ]
    expect(await soundSetStore().add(making('b', samples))).toEqual({ ended: 'no-room' })
    vi.restoreAllMocks()
    expect(await keysIn('samples')).toHaveLength(3)
    expect(soundSetStore().sets()?.map(({ name }) => name)).toEqual(['a'])
    expect(await namesIn(newTab())).toEqual(['a'])
    // It can be added once there is room.
    expect(await soundSetStore().add(making('b'))).toMatchObject({ ended: 'stored' })
  })

  test('is told also when the import says something else about it, or nothing (rule K4)', async () => {
    refusePutsFrom(1, () => {
      throw noRoom()
    })
    const handing = async (keep: Keep) => {
      for (const key of ['kick-1-1', 'kick-1-2', 'snare-1-1']) await keep(key, big())
    }
    const saysElse = soundSetStore().add((keep) => handing(keep).then(() => importedSet('a'), () => Promise.reject(new Error('Broken file'))))
    expect(await saysElse).toEqual({ ended: 'no-room' })
    const saysNothing = soundSetStore().add((keep) => handing(keep).then(() => importedSet('a'), () => importedSet('a')))
    expect(await saysNothing).toEqual({ ended: 'no-room' })
  })
})

test('the first import asks the browser to keep the app’s data, once, and does not wait for the answer (rule K4)', async () => {
  const persist = vi.fn(() => new Promise<boolean>(() => {}))
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { storage: { persist } }))
  await namesIn(soundSetStore())
  expect(persist).not.toHaveBeenCalled()
  await imported('a')
  await imported('b')
  expect(persist).toHaveBeenCalledTimes(1)
})

describe('a sound set that is removed', () => {
  test('is gone with its samples, and the others stay (rule K3)', async () => {
    const a = await imported('a')
    const b = await imported('b')
    const playing = await soundSetStore().open(a.id)
    await soundSetStore().remove(a.id)

    expect(soundSetStore().sets()).toEqual([b])
    expect(await soundSetStore().open(a.id)).toBeUndefined()
    await expect(playing?.sample('kick-1-1')).rejects.toThrow()
    expect(await keysIn('sets')).toEqual([b.id])
    expect((await keysIn('samples')).map(([id]) => id)).toEqual([b.id, b.id, b.id])
  })
})

describe('the other open tabs', () => {
  test('show a set that was added, and no longer one that was removed (rule K5)', async () => {
    const { result } = renderHook(useSoundSets)
    expect(result.current).toBeUndefined()
    await waitFor(() => expect(result.current).toEqual([]))
    const other = newTab()
    const a = await imported('a', other)
    await waitFor(() => expect(result.current).toEqual([a]))
    await other.remove(a.id)
    await waitFor(() => expect(result.current).toEqual([]))
  })

  test('catch up when they are shown again after they were asleep, and draw nothing anew when nothing has changed (rule K5)', async () => {
    const other = newTab()
    await imported('a')
    const told = vi.fn()
    soundSetStore().subscribe(told)
    vi.stubGlobal('BroadcastChannel', undefined)
    await imported('b', other)
    await soundSetStore().settled()
    expect(told).not.toHaveBeenCalled()

    document.dispatchEvent(new Event('visibilitychange'))
    await soundSetStore().settled()
    const shown = soundSetStore().sets()
    expect(shown?.map(({ name }) => name)).toEqual(['a', 'b'])
    document.dispatchEvent(new Event('visibilitychange'))
    await soundSetStore().settled()
    expect(soundSetStore().sets()).toBe(shown)
    expect(told).toHaveBeenCalledTimes(1)
  })
})

describe('a browser without a usable IndexedDB', () => {
  test.each<[string, () => void]>([
    ['has none', () => vi.stubGlobal('indexedDB', undefined)],
    [
      'does not let the app open it',
      () =>
        void vi.spyOn(indexedDB, 'open').mockImplementation(() => {
          throw new DOMException('Not here', 'SecurityError')
        }),
    ],
    ['never answers', () => void vi.spyOn(indexedDB, 'open').mockImplementation(() => ({}) as IDBOpenDBRequest)],
  ])('keeps a set in memory when it %s: it can be played and removed, and is gone when the app is started again', async (_, broken) => {
    broken()
    const tab = newTab({ openLimit: 5 })
    const added = await tab.add(making('a', [['unused', pcm(1)], ...itsSamples()]))
    if (added.ended !== 'memory') throw new Error(added.ended)
    expect(await namesIn(tab)).toEqual(['a'])
    const source = await tab.open(added.set.id)
    expect(source?.set).toEqual(added.set)
    // More than once: what was handed out before is not what is kept.
    for (let times = 0; times < 2; times++) {
      const sample = await source!.sample('snare-1-1')
      expect(sample).toEqual(pcm(3, -3))
      if (sample.kind === 'pcm16') sample.samples.fill(0)
    }
    await expect(source?.sample('unused')).rejects.toThrow()
    await expect(tab.add(making('b', itsSamples().slice(1)))).rejects.toThrow('kick-1-1')
    expect(await namesIn(newTab({ openLimit: 5 }))).toEqual([])

    await tab.remove(added.set.id)
    expect(await namesIn(tab)).toEqual([])
    expect(await tab.open(added.set.id)).toBeUndefined()
  })
})

test('a browser that never answers is waited for once', async () => {
  const open = vi.spyOn(indexedDB, 'open').mockImplementation(() => ({}) as IDBOpenDBRequest)
  const tab = newTab({ openLimit: 5 })
  expect(await namesIn(tab)).toEqual([])
  expect(await tab.open('a')).toBeUndefined()
  expect(await tab.add(making('a'))).toMatchObject({ ended: 'memory' })
  expect(open).toHaveBeenCalledTimes(1)
})

test('a connection that the browser has dropped is opened again', async () => {
  const { id } = await imported('a')
  const source = await soundSetStore().open(id)
  const transaction = IDBDatabase.prototype.transaction
  vi.spyOn(IDBDatabase.prototype, 'transaction')
    .mockImplementationOnce(() => {
      throw new DOMException('The connection is closing', 'InvalidStateError')
    })
    .mockImplementation(transaction)
  expect(await source?.sample('kick-1-1')).toEqual(pcm(1, -1, 32767))
  await imported('b')
  expect(await namesIn(newTab())).toEqual(['a', 'b'])
})
