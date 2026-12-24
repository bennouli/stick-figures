import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { tabLocks } from '@/lib/locks'
import { imported, importedSet, itsSamples, keysIn, leaveSample, pcm } from '@/test/importedSets'
import { inIndexedDB } from '@/test/tabs'
import { BUILT_IN } from '../../builtIn'
import { startChoosing } from '../../choose'
import { samplesToDecode } from '../../toDecode'
import type { Pcm16 } from '../database'
import { createSoundSetStore, soundSetStore, type SoundSetStore } from '../soundSetStore'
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
const big = (): Pcm16 => ({ ...pcm(), samples: new Int16Array(BIG / 2) })

describe('a sound set that is added', () => {
  test('is on the device with its samples, also when the app is started again (rule K1)', async () => {
    const set = importedSet('a', 'Studio')
    expect(await soundSetStore().add(set, itsSamples())).toBe('stored')

    const later = newTab()
    expect(await namesIn(later)).toEqual(['Studio'])
    const source = await later.open('a')
    expect(source?.set).toEqual(set)
    for (const [key, data] of itsSamples()) expect(await source?.sample(key)).toEqual(data)
  })

  test('plays as the built-in one does: its samples are chosen by stroke and read by their keys', async () => {
    await imported('a')
    const source = (await soundSetStore().open('a'))!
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

  test('is listed after those that were added before it', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000)
    await imported('z')
    clock.mockReturnValue(2000)
    await imported('a')
    expect(await namesIn(newTab())).toEqual(['z', 'a'])
  })

  test('is stored in parts, each sample asked for only when there is room for it, and listed once it is complete (rule K1)', async () => {
    const seen: unknown[] = []
    async function* samples(): AsyncGenerator<[string, Pcm16]> {
      yield ['kick-1-1', big()]
      yield ['kick-1-2', big()]
      seen.push(await keysIn('samples'), await keysIn('sets'), await namesIn(newTab()))
      yield ['snare-1-1', big()]
    }
    await soundSetStore().add(importedSet('a'), samples())
    expect(seen).toEqual([[['a', 'kick-1-1']], [], []])
    expect(await keysIn('samples')).toHaveLength(3)
    expect(await keysIn('sets')).toEqual(['a'])
  })

  test('has only the samples its takes name, and of each only its own bytes', async () => {
    const [first, ...others] = itsSamples()
    const partOfMore = { ...pcm(), samples: Int16Array.from([9, 9, 1, -1, 32767, 9]).subarray(2, 5) }
    const reused = partOfMore.samples
    function* samples(): Generator<[string, Pcm16]> {
      yield [first[0], partOfMore]
      yield ['unused', pcm(1)]
      yield* others
    }
    await soundSetStore().add(importedSet('a'), samples())
    expect(await keysIn('samples')).toHaveLength(3)
    const read = (await (await soundSetStore().open('a'))!.sample('kick-1-1')) as Pcm16
    expect(read).toEqual(first[1])
    expect(read.samples.buffer.byteLength).toBe(reused.byteLength)
  })

  test('needs an id of its own, and does no harm to the set that has it', async () => {
    await imported('a')
    await expect(soundSetStore().add(importedSet('a', 'Another'), itsSamples())).rejects.toThrow()
    await expect(soundSetStore().add(importedSet(BUILT_IN.id), itsSamples())).rejects.toThrow()
    expect(await namesIn(newTab())).toEqual(['a'])
    expect(await keysIn('samples')).toHaveLength(3)
  })
})

describe('an import that does not get to its end', () => {
  test.each<[string, () => Generator<[string, Pcm16]>]>([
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
    await expect(soundSetStore().add(importedSet('a'), samples())).rejects.toThrow(/Broken file|snare-1-1/)
    expect(await keysIn('samples')).toEqual([])
    expect(await namesIn(newTab())).toEqual([])
  })

  test('leaves nothing behind when it is cancelled (rule K1)', async () => {
    const cancelling = new AbortController()
    function* samples(): Generator<[string, Pcm16]> {
      yield ['kick-1-1', big()]
      yield ['kick-1-2', big()]
      cancelling.abort()
      yield ['snare-1-1', pcm(1)]
    }
    await expect(soundSetStore().add(importedSet('a'), samples(), cancelling.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(await keysIn('samples')).toEqual([])
    expect(await keysIn('sets')).toEqual([])
  })

  test('leaves what it could not remove to the next import, which removes it first and nothing else (rule K1)', async () => {
    await imported('a')
    await leaveSample('cut-off', 'kick-1-1')
    await leaveSample('cut-off', 'kick-1-2')
    await leaveSample('b', 'left over')
    let atStart: unknown
    async function* samples(): AsyncGenerator<[string, Pcm16]> {
      atStart = await keysIn('samples')
      yield* itsSamples()
    }
    const ofSet = (id: string) => itsSamples().map(([key]) => [id, key])
    await soundSetStore().add(importedSet('b'), samples())
    expect(atStart).toEqual(ofSet('a'))
    expect(await keysIn('samples')).toEqual([...ofSet('a'), ...ofSet('b')])
  })

  test('is not taken for one by another tab’s import, which waits for it (rule K1)', async () => {
    const locks = tabLocks()
    const [here, there] = [newTab({ locks }), newTab({ locks })]
    let other: Promise<unknown> | undefined
    async function* samples(): AsyncGenerator<[string, Pcm16]> {
      yield ['kick-1-1', big()]
      yield ['kick-1-2', big()]
      other = imported('b', there)
      // As long as the other one needs when it does not wait.
      await new Promise((resolve) => setTimeout(resolve, 50))
      yield ['snare-1-1', pcm(1)]
    }
    expect(await here.add(importedSet('a'), samples())).toBe('stored')
    await other
    expect(await namesIn(newTab())).toEqual(['a', 'b'])
    expect(await keysIn('samples')).toHaveLength(6)
  })

  test('is not stored as complete when another tab took its samples for leftovers, in a browser without Web Locks (rule K1)', async () => {
    async function* samples(): AsyncGenerator<[string, Pcm16]> {
      yield ['kick-1-1', big()]
      yield ['kick-1-2', big()]
      await imported('b', newTab())
      yield ['snare-1-1', pcm(1)]
    }
    await expect(newTab().add(importedSet('a'), samples())).rejects.toThrow()
    expect(await keysIn('sets')).toEqual(['b'])
    expect(await keysIn('samples')).toHaveLength(3)
  })

  test('goes on without the browser’s lock when that is refused, and asks for every sample once', async () => {
    const refusing = { request: () => Promise.reject(new DOMException('No locks here', 'SecurityError')) }
    expect(await newTab({ locks: refusing }).add(importedSet('a'), itsSamples())).toBe('stored')
    // An error of the import's own is not one of the lock.
    const samples = vi.fn(() => {
      throw new Error('Broken file')
    })
    await expect(newTab({ locks: tabLocks() }).add(importedSet('b'), { [Symbol.iterator]: samples })).rejects.toThrow('Broken file')
    expect(samples).toHaveBeenCalledTimes(1)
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
    const samples: Array<[string, Pcm16]> = [
      ['kick-1-1', big()],
      ['kick-1-2', big()],
      ['snare-1-1', big()],
    ]
    expect(await soundSetStore().add(importedSet('b'), samples)).toBe('no-room')
    vi.restoreAllMocks()
    expect(await keysIn('sets')).toEqual(['a'])
    expect(await keysIn('samples')).toHaveLength(3)
    expect(soundSetStore().sets()?.map(({ id }) => id)).toEqual(['a'])
    // The same set can be added once there is room.
    expect(await soundSetStore().add(importedSet('b'), itsSamples())).toBe('stored')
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
    await imported('a')
    await imported('b')
    const playing = await soundSetStore().open('a')
    await soundSetStore().remove('a')

    expect(soundSetStore().sets()?.map(({ id }) => id)).toEqual(['b'])
    expect(await soundSetStore().open('a')).toBeUndefined()
    await expect(playing?.sample('kick-1-1')).rejects.toThrow()
    expect(await keysIn('sets')).toEqual(['b'])
    expect((await keysIn('samples')).map(([id]) => id)).toEqual(['b', 'b', 'b'])
  })
})

describe('the other open tabs', () => {
  test('show a set that was added, and no longer one that was removed (rule K5)', async () => {
    const { result } = renderHook(useSoundSets)
    expect(result.current).toBeUndefined()
    await waitFor(() => expect(result.current).toEqual([]))
    const other = newTab()
    await imported('a', other)
    await waitFor(() => expect(result.current).toEqual([importedSet('a')]))
    await other.remove('a')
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
    expect(shown?.map(({ id }) => id)).toEqual(['a', 'b'])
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
    expect(await tab.add(importedSet('a'), itsSamples())).toBe('memory')
    expect(await namesIn(tab)).toEqual(['a'])
    await expect(tab.add(importedSet('a'), itsSamples())).rejects.toThrow()
    const source = await tab.open('a')
    expect(await source?.sample('snare-1-1')).toEqual(pcm(3, -3))
    await expect(source?.sample('cowbell')).rejects.toThrow()
    expect(await namesIn(newTab({ openLimit: 5 }))).toEqual([])

    await tab.remove('a')
    expect(await namesIn(tab)).toEqual([])
    expect(await tab.open('a')).toBeUndefined()
  })
})

test('a connection that the browser has dropped is opened again', async () => {
  await imported('a')
  const source = await soundSetStore().open('a')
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
