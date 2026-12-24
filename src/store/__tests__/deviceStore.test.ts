import { afterEach, describe, expect, it, vi } from 'vitest'
import { inIndexedDB, otherTab, startAgain, storeAsItIs } from '../../test/tabs'
import { ARRIVAL } from '../database'
import { connecting, type DeviceStep, removingAccountData } from '../device'
import { createDeviceStore, deviceStore } from '../deviceStore'
import { contentsOf, heldAt, saving, removing, type Step } from '../held'
import type { DeviceRecord, RecordKey } from '../record'

// The device store with an IndexedDB in memory. Every test starts with an empty database and the app's
// store loaded from it. Another store over the same database is another tab of the same browser.

const NOW = 5000
const own = (id: string, title = id) => ({ exercise: { id, title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } })
const exercise = (id: string): RecordKey => ({ kind: 'exercise', id })
/** The user saves an exercise that was not there. */
const save = (id: string, title = id): Step => saving(exercise(id), own(id, title), null, NOW)
/** The titles of the exercises a store shows. */
const titles = (store = deviceStore()) => contentsOf(store.records(), 'exercise').map(({ content }) => content.exercise.title)
/** A record as a device without an account holds it. */
const unsent = (key: RecordKey, doc: object): DeviceRecord => ({ ...key, arrival: 0, state: 'unsent', doc, savedAt: NOW, base: null })

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the device store', () => {
  it('D1: keeps exercises, routines, the user settings and Keep running in IndexedDB, one record each under its kind and id', async () => {
    const records = [
      unsent({ kind: 'exercise', id: 'r1' }, own('r1')),
      unsent({ kind: 'routine', id: 'r1' }, { id: 'r1', name: 'Warm-up', items: [] }),
      unsent({ kind: 'routine-prefs', id: 'r1' }, { keepRunning: false }),
      unsent({ kind: 'settings', id: 'user' }, { autofill: false, voices: 'separate' }),
    ]
    deviceStore().change(() => records.map((record) => [record, record]))
    await deviceStore().settled()
    expect((await inIndexedDB()).records).toEqual(records)
    expect({ ...localStorage }).toEqual({})
  })

  it("D1: keeps the device's counter of arrivals beside the records, and it starts at 0", async () => {
    expect((await inIndexedDB()).meta.get(ARRIVAL)).toBe(0)
    deviceStore().change(save('a'))
    await startAgain()
    expect((await inIndexedDB()).meta.get(ARRIVAL)).toBe(0)
  })

  it('D2: shows nothing before it is loaded, and everything once it is', async () => {
    deviceStore().change(save('a'))
    deviceStore().change(save('b'))
    await deviceStore().settled()
    const store = createDeviceStore()
    expect(store.mode()).toBe('starting')
    expect(titles(store)).toEqual([])
    await store.load()
    expect(store.mode()).toBe('stored')
    expect(titles(store)).toEqual(['a', 'b'])
    store.close()
  })

  it('D3: has a change at once, and still has it after the app is started again', async () => {
    deviceStore().change(save('a'))
    expect(titles()).toEqual(['a'])
    await startAgain()
    expect(titles()).toEqual(['a'])
    deviceStore().change(removing(exercise('a'), NOW))
    expect(titles()).toEqual([])
    await startAgain()
    expect(titles()).toEqual([])
  })

  it('D3: shows a record that is saved again as it was saved last, here and in another tab', async () => {
    const tab = await otherTab()
    deviceStore().change(save('a', 'First'))
    deviceStore().change(save('a', 'Second'))
    expect(titles()).toEqual(['Second'])
    await deviceStore().settled()
    await tab.settled()
    expect(titles(tab)).toEqual(['Second'])
    tab.change(save('a', 'Third'))
    await tab.settled()
    await deviceStore().settled()
    expect(titles()).toEqual(['Third'])
  })

  it('D3: tells its listeners of a change once, when it is made, and not again when it is stored', async () => {
    const told = vi.fn()
    const stop = deviceStore().subscribe(told)
    deviceStore().change(save('a'))
    expect(told).toHaveBeenCalledTimes(1)
    await deviceStore().settled()
    expect(told).toHaveBeenCalledTimes(1)
    stop()
    deviceStore().change(save('b'))
    expect(told).toHaveBeenCalledTimes(1)
  })

  it('D3: keeps showing every change of several made in a row while the first of them is being stored', async () => {
    const shown: string[][] = []
    deviceStore().subscribe(() => shown.push(titles()))
    deviceStore().change(save('a'))
    deviceStore().change(save('b'))
    deviceStore().change(removing(exercise('a'), NOW))
    await deviceStore().settled()
    // Never a step back to what IndexedDB held in between.
    expect(shown).toEqual([['a'], ['a', 'b'], ['b']])
    await startAgain()
    expect(titles()).toEqual(['b'])
  })

  it('D3: gives out the same records for as long as nothing changes', async () => {
    deviceStore().change(save('a'))
    const records = deviceStore().records()
    await deviceStore().settled()
    expect(deviceStore().records()).toBe(records)
    deviceStore().change(() => [])
    expect(deviceStore().records()).toBe(records)
  })

  it('D4: another open tab shows the change without a reload', async () => {
    const tab = await otherTab()
    const told = vi.fn()
    tab.subscribe(told)
    deviceStore().change(save('a'))
    await deviceStore().settled()
    await tab.settled()
    expect(titles(tab)).toEqual(['a'])
    expect(told).toHaveBeenCalledTimes(1)
  })

  it('D4: a record that another tab did not change stays the same object, so nothing that shows it is drawn again', async () => {
    deviceStore().change(save('a'))
    await deviceStore().settled()
    const tab = await otherTab()
    const before = heldAt(deviceStore().records(), exercise('a'))
    tab.change(save('b'))
    await tab.settled()
    await deviceStore().settled()
    expect(titles()).toEqual(['a', 'b'])
    expect(heldAt(deviceStore().records(), exercise('a'))).toBe(before)
  })

  it('D4: a tab that is closed hears nothing more', async () => {
    const tab = await otherTab()
    tab.close()
    deviceStore().change(save('a'))
    await deviceStore().settled()
    await tab.settled()
    expect(titles(tab)).toEqual([])
  })

  it('D11: a change is made to the records as IndexedDB holds them, not as the tab remembers them', async () => {
    deviceStore().change(save('a'))
    await deviceStore().settled()
    const tab = await otherTab()
    // The other tab deletes the exercise, and this tab has not heard of it yet.
    tab.change(removing(exercise('a'), NOW))
    await tab.settled()
    expect(titles()).toEqual(['a'])
    // A change that depends on the exercise being there: a second one is saved only beside it.
    deviceStore().change((held, unreadable) => (heldAt(held, exercise('a')) ? save('b')(held, unreadable) : []))
    expect(titles()).toEqual(['a', 'b'])
    await deviceStore().settled()
    expect(titles()).toEqual([])
    await startAgain()
    expect(titles()).toEqual([])
  })

  it('D11: a tab that is behind writes its own change and nothing else, and has caught up once that is stored', async () => {
    const tab = await otherTab()
    tab.change(save('a', 'From the other tab'))
    await tab.settled()
    expect(titles()).toEqual([])
    deviceStore().change(save('b'))
    expect(titles()).toEqual(['b'])
    await deviceStore().settled()
    expect(titles()).toEqual(['From the other tab', 'b'])
    await tab.settled()
    expect(titles(tab)).toEqual(['From the other tab', 'b'])
  })

  describe('in a browser where tabs cannot tell each other', () => {
    /** The app's store with no channel to the other tabs, and one other tab that has saved an exercise. */
    const unheard = async () => {
      vi.stubGlobal('BroadcastChannel', undefined)
      await startAgain()
      const tab = await otherTab()
      tab.change(save('a'))
      await tab.settled()
      await deviceStore().settled()
    }
    const becomes = async (state: DocumentVisibilityState) => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
      document.dispatchEvent(new Event('visibilitychange'))
      await deviceStore().settled()
    }

    it('D3: a change is stored all the same, and the store goes on with IndexedDB behind it', async () => {
      await unheard()
      deviceStore().change(save('b'))
      await deviceStore().settled()
      expect(deviceStore().mode()).toBe('stored')
      expect((await inIndexedDB()).records).toHaveLength(2)
    })

    it('D11: a tab that was asleep reads the store when it is shown again', async () => {
      await unheard()
      expect(titles()).toEqual([])
      await becomes('visible')
      expect(titles()).toEqual(['a'])
    })

    it('D11: a tab that goes to sleep reads nothing', async () => {
      await unheard()
      await becomes('hidden')
      expect(titles()).toEqual([])
    })

    it('D11: a store that is closed does not read when its tab is shown again', async () => {
      await unheard()
      const closed = deviceStore()
      closed.close()
      await becomes('visible')
      expect(titles(closed)).toEqual([])
    })
  })

  it('D10: a record whose content the app cannot read stays stored as it is, and is not shown', async () => {
    const newer = unsent(exercise('n'), { exercise: { id: 'n', title: 'From a newer version', bars: [] } })
    await storeAsItIs(newer)
    await startAgain()
    expect(titles()).toEqual([])
    deviceStore().change(save('a'))
    await startAgain()
    expect(titles()).toEqual(['a'])
    expect((await inIndexedDB()).records).toContainEqual(newer)
  })

  it('D10: what is stored and is no record this version knows stays as it is, also when something is saved under its id', async () => {
    const unknown = { kind: 'exercise', id: 'n', arrival: 3, state: 'merging', theirs: own('n') }
    await storeAsItIs(unknown)
    await startAgain()
    expect(titles()).toEqual([])
    deviceStore().change(save('n'))
    deviceStore().change(save('a'))
    await deviceStore().settled()
    expect(titles()).toEqual(['a'])
    expect((await inIndexedDB()).records).toContainEqual(unknown)
    deviceStore().change(removing(exercise('n'), NOW))
    await deviceStore().settled()
    expect((await inIndexedDB()).records).toContainEqual(unknown)
  })
})

describe('the names of what this version of the app cannot read', () => {
  const unknown = (id: string) => ({ kind: 'exercise', id, arrival: 3, state: 'merging', theirs: own(id) })

  it('E11: are known as soon as the store is loaded, and are none when everything can be read', async () => {
    deviceStore().change(save('a'))
    await startAgain()
    expect([...deviceStore().unreadable()]).toEqual([])

    await storeAsItIs(unknown('n'))
    await startAgain()

    expect([...deviceStore().unreadable()]).toEqual(['exercise/n'])
  })

  it('E11: are the same object until one is added or goes, and whoever listens is told then', async () => {
    await storeAsItIs(unknown('n'))
    await startAgain()
    const told = vi.fn()
    deviceStore().subscribe(told)
    const before = deviceStore().unreadable()

    deviceStore().change(save('a'))
    await deviceStore().settled()
    expect(deviceStore().unreadable()).toBe(before)
    expect(told).toHaveBeenCalledTimes(1)

    // A newer version of the app stores another one in the place of a record that could be read.
    await storeAsItIs(unknown('m'))
    document.dispatchEvent(new Event('visibilitychange'))
    await deviceStore().settled()
    expect([...deviceStore().unreadable()]).toEqual(['exercise/m', 'exercise/n'])
    expect(told).toHaveBeenCalledTimes(2)

    // As many as before, but not the same ones.
    await deviceStore().carryOut(() => ({ clear: true, changes: [], answer: undefined }))
    await storeAsItIs(unknown('m'))
    await storeAsItIs(unknown('o'))
    document.dispatchEvent(new Event('visibilitychange'))
    await deviceStore().settled()
    expect([...deviceStore().unreadable()]).toEqual(['exercise/m', 'exercise/o'])
  })

  it('A14: are none once an account’s data is removed: what could not be read goes with it', async () => {
    await storeAsItIs(unknown('n'))
    await startAgain()
    await deviceStore().carryOut(() => ({ clear: true, changes: [], answer: undefined }))
    expect([...deviceStore().unreadable()]).toEqual([])
  })
})

describe('without a usable IndexedDB', () => {
  it.each<[string, () => void]>([
    ['the browser has none', () => vi.stubGlobal('indexedDB', undefined)],
    [
      'the browser refuses to open it',
      () =>
        vi.spyOn(indexedDB, 'open').mockImplementation(() => {
          throw new DOMException('The operation is insecure.', 'SecurityError')
        }),
    ],
    [
      'opening it fails',
      () =>
        vi.spyOn(indexedDB, 'open').mockImplementation(() => {
          const request = { error: new DOMException('No room', 'QuotaExceededError') } as IDBOpenDBRequest
          queueMicrotask(() => request.onerror?.(new Event('error')))
          return request
        }),
    ],
    ['what it holds cannot be read', () => vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => { throw new DOMException('Gone', 'InvalidStateError') })], // prettier-ignore
  ])('D8: the store runs from memory for this visit: %s', async (_, breakIt) => {
    breakIt()
    const store = createDeviceStore()
    const told = vi.fn()
    store.subscribe(told)
    await store.load()
    expect(store.mode()).toBe('memory')
    expect(told).toHaveBeenCalledTimes(1)
    store.change(save('a'))
    store.change(save('b'))
    expect(titles(store)).toEqual(['a', 'b'])
    await store.settled()
    expect(titles(store)).toEqual(['a', 'b'])
  })

  describe('because it does not answer when it is opened', () => {
    /** A browser whose IndexedDB takes the request to open and does not answer it. Gives back that request. */
    const browserThatDoesNotAnswer = () => {
      const request = {} as { result: IDBDatabase; onsuccess: ((event: Event) => void) | null }
      vi.spyOn(indexedDB, 'open').mockReturnValue(request as IDBOpenDBRequest)
      return request
    }
    /** A store that is loading while the clock is the test's. Gives back the store and what tells whether it has loaded. */
    const loading = () => {
      vi.useFakeTimers()
      const store = createDeviceStore()
      const state = { loaded: false }
      void store.load().then(() => (state.loaded = true))
      return { store, state }
    }

    it('D8: a browser whose IndexedDB has not answered 3 seconds after it was asked to open counts as offering none', async () => {
      browserThatDoesNotAnswer()
      const { store, state } = loading()
      await vi.advanceTimersByTimeAsync(2999)
      expect(state.loaded).toBe(false)
      expect(store.mode()).toBe('starting')
      await vi.advanceTimersByTimeAsync(1)
      expect(state.loaded).toBe(true)
      expect(store.mode()).toBe('memory')
      store.change(save('a'))
      expect(titles(store)).toEqual(['a'])
    })

    it('D8: an IndexedDB that answers after the 3 seconds is closed and ignored: the store goes on from memory', async () => {
      const request = browserThatDoesNotAnswer()
      const { store } = loading()
      await vi.advanceTimersByTimeAsync(3000)
      const late = { close: vi.fn(), transaction: vi.fn() }
      request.result = late as unknown as IDBDatabase
      request.onsuccess?.(new Event('success'))
      expect(late.close).toHaveBeenCalledTimes(1)
      store.change(save('a'))
      await vi.advanceTimersByTimeAsync(0)
      await store.settled()
      expect(store.mode()).toBe('memory')
      expect(titles(store)).toEqual(['a'])
      expect(late.transaction).not.toHaveBeenCalled()
    })

    it('D8: an IndexedDB that answers within the 3 seconds is used, and is not closed when they are over', async () => {
      const request = browserThatDoesNotAnswer()
      const { state } = loading()
      await vi.advanceTimersByTimeAsync(2999)
      // What it holds cannot be read, so the store ends in memory all the same: but only after it was asked.
      const inTime = {
        close: vi.fn(),
        transaction: vi.fn(() => {
          throw new DOMException('Gone', 'InvalidStateError')
        }),
      }
      request.result = inTime as unknown as IDBDatabase
      request.onsuccess?.(new Event('success'))
      await vi.advanceTimersByTimeAsync(0)
      expect(state.loaded).toBe(true)
      expect(inTime.transaction).toHaveBeenCalledTimes(1)
      const closed = inTime.close.mock.calls.length
      await vi.advanceTimersByTimeAsync(5000)
      expect(inTime.close).toHaveBeenCalledTimes(closed)
    })

    it('D8: the time to wait is the store\'s to be given: a store told to wait 50 ms gives up after 50', async () => {
      browserThatDoesNotAnswer()
      vi.useFakeTimers()
      const store = createDeviceStore(50)
      void store.load()
      await vi.advanceTimersByTimeAsync(49)
      expect(store.mode()).toBe('starting')
      await vi.advanceTimersByTimeAsync(1)
      expect(store.mode()).toBe('memory')
    })
  })

  it('D8: a change that can never be written stays shown, and the store runs from memory from then on: nothing that came after it is stored before it', async () => {
    deviceStore().change(save('a'))
    await deviceStore().settled()
    const told = vi.fn()
    deviceStore().subscribe(told)
    // IndexedDB cannot store a function.
    deviceStore().change(() => [[exercise('b'), unsent(exercise('b'), { ...own('b'), play: () => {} })]])
    deviceStore().change(save('c'))
    await deviceStore().settled()
    expect(deviceStore().mode()).toBe('memory')
    expect(titles()).toEqual(['a', 'b', 'c'])
    expect(told).toHaveBeenCalledTimes(3)
    deviceStore().change(save('d'))
    expect(titles()).toEqual(['a', 'b', 'c', 'd'])
    await deviceStore().settled()
    expect((await inIndexedDB()).records.map((record) => (record as DeviceRecord).id)).toEqual(['a'])
  })

  it('D8: a store that cannot be read again, also not over a new connection, runs from memory with what it shows', async () => {
    deviceStore().change(save('a'))
    await deviceStore().settled()
    const tab = await otherTab()
    vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
      throw new DOMException('Gone', 'InvalidStateError')
    })
    document.dispatchEvent(new Event('visibilitychange'))
    await deviceStore().settled()
    expect(deviceStore().mode()).toBe('memory')
    expect(titles()).toEqual(['a'])
    expect(tab.mode()).toBe('stored')
  })
})

describe('a step on everything the device holds', () => {
  /** A step as a sync run makes it: it adds a record under a new arrival number, raises the counter, and gives the number back. */
  const arriving =
    (id: string): DeviceStep<number> =>
    ({ remembered }) => {
      const arrival = remembered.arrival + 1
      return { changes: [[exercise(id), { ...unsent(exercise(id), own(id)), arrival }]], remembered: { ...remembered, arrival }, answer: arrival }
    }

  it('D11: is carried out on what IndexedDB holds, in one transaction with what it remembers, and gives back its answer once that is stored', async () => {
    expect(await deviceStore().carryOut(arriving('a'))).toBe(1)

    const stored = await inIndexedDB()
    expect(stored.records).toEqual([{ ...unsent(exercise('a'), own('a')), arrival: 1 }])
    expect(stored.meta.get(ARRIVAL)).toBe(1)
    expect(titles()).toEqual(['a'])
  })

  it('D11: is made to what IndexedDB holds at that moment, not to what the tab remembers', async () => {
    const tab = await otherTab()
    // Both at once: neither tab has heard of the other's step when it asks for its own.
    const numbers = await Promise.all([deviceStore().carryOut(arriving('a')), tab.carryOut(arriving('b'))])

    expect(numbers.toSorted()).toEqual([1, 2])
    expect((await inIndexedDB()).meta.get(ARRIVAL)).toBe(2)
  })

  it('D4: another open tab shows what the step changed, and the store is settled only once it is stored', async () => {
    const tab = await otherTab()
    void deviceStore().carryOut(arriving('a'))
    expect(titles()).toEqual([])

    await deviceStore().settled()
    expect(titles()).toEqual(['a'])
    await tab.settled()
    expect(titles(tab)).toEqual(['a'])
  })

  it('D4: another open tab is told of a step that changes a record and nothing else, and of one that changes only what the device remembers', async () => {
    const tab = await otherTab()
    await deviceStore().carryOut(() => ({ changes: [[exercise('a'), unsent(exercise('a'), own('a'))]], answer: undefined }))
    await tab.settled()
    expect(titles(tab)).toEqual(['a'])

    const reads = vi.spyOn(IDBDatabase.prototype, 'transaction')
    await deviceStore().carryOut(({ remembered }) => ({ changes: [], remembered: { ...remembered, arrival: 5 }, answer: undefined }))
    await tab.settled()
    // The step's own transaction, and the other tab reading the store again.
    expect(reads).toHaveBeenCalledTimes(2)
  })

  it('D4: a step that changes nothing tells no other tab', async () => {
    const tab = await otherTab()
    const reads = vi.spyOn(IDBDatabase.prototype, 'transaction')

    expect(await deviceStore().carryOut(({ remembered }) => ({ changes: [], answer: remembered.arrival }))).toBe(0)
    await tab.settled()

    // The one transaction is the step's own: nobody read the store again because of it.
    expect(reads).toHaveBeenCalledTimes(1)
  })

  it('D3: keeps showing a change of the user’s that is still being stored when the step is', async () => {
    deviceStore().change(save('mine'))
    await deviceStore().carryOut(arriving('theirs'))
    expect(titles()).toEqual(['mine', 'theirs'])
  })

  it('D10: writes nothing in the place of what this version of the app cannot read', async () => {
    await storeAsItIs({ kind: 'exercise', id: 'a', arrival: 4, state: 'from-a-newer-version' })
    await startAgain()

    await deviceStore().carryOut(arriving('a'))

    expect((await inIndexedDB()).records).toEqual([{ kind: 'exercise', id: 'a', arrival: 4, state: 'from-a-newer-version' }])
  })

  it('D10: is told the names of what this version of the app cannot read', async () => {
    await storeAsItIs({ kind: 'exercise', id: 'a', arrival: 4, state: 'from-a-newer-version' })
    await startAgain()

    expect(await deviceStore().carryOut(({ unreadable }) => ({ changes: [], answer: [...unreadable] }))).toEqual(['exercise/a'])
  })

  it('D8: fails in a store that runs from memory, and before the store is loaded: there is nothing it could be stored in', async () => {
    const starting = createDeviceStore()
    await expect(starting.carryOut(arriving('a'))).rejects.toThrow('no IndexedDB')

    vi.stubGlobal('indexedDB', undefined)
    await starting.load()
    expect(starting.mode()).toBe('memory')
    await expect(starting.carryOut(arriving('a'))).rejects.toThrow('no IndexedDB')
    expect(titles(starting)).toEqual([])
  })

  it('D8: a step that cannot be stored fails, stores nothing of itself, and the store runs from memory from then on', async () => {
    // IndexedDB cannot store a function.
    const failing = deviceStore().carryOut(({ remembered }) => ({
      changes: [[exercise('b'), unsent(exercise('b'), { ...own('b'), play: () => {} })]],
      remembered: { ...remembered, arrival: 9 },
      answer: undefined,
    }))

    await expect(failing).rejects.toThrow()
    await deviceStore().settled()
    expect(deviceStore().mode()).toBe('memory')
    const stored = await inIndexedDB()
    expect([stored.records, stored.meta.get(ARRIVAL)]).toEqual([[], 0])
  })
})

describe('the account the device is connected to, as the store shows it', () => {
  const ANNA = { id: 'anna', email: 'anna@example.com' }
  const annas = { account: 'anna', email: 'anna@example.com', session: 'holds' }
  const sessionEnds: DeviceStep<void> = ({ remembered }) => ({ changes: [], remembered: { ...remembered, ...(remembered.connected && { connected: { ...remembered.connected, session: 'ended' } }) }, answer: undefined })

  it('Y3: a device that was never connected shows no account', () => {
    expect(deviceStore().connected()).toBeUndefined()
  })

  it('A7: is shown as soon as the device is connected, and again when the app is started, before anything is drawn', async () => {
    await deviceStore().carryOut(connecting(ANNA))
    expect(deviceStore().connected()).toEqual(annas)

    await startAgain()

    expect(deviceStore().connected()).toEqual(annas)
  })

  it('A7: is nothing before the store is loaded', async () => {
    await deviceStore().carryOut(connecting(ANNA))
    const store = createDeviceStore()
    expect(store.connected()).toBeUndefined()
    await store.load()
    expect(store.connected()).toEqual(annas)
    store.close()
  })

  it('D4: another open tab shows it without a reload, and that the session has ended, and that the account’s data is gone', async () => {
    const tab = await otherTab()
    const heard = vi.fn()
    tab.subscribe(heard)

    await deviceStore().carryOut(connecting(ANNA))
    await tab.settled()
    expect(tab.connected()).toEqual(annas)
    expect(heard).toHaveBeenCalledTimes(1)

    await deviceStore().carryOut(sessionEnds)
    await tab.settled()
    expect(tab.connected()).toEqual({ ...annas, session: 'ended' })
    expect(heard).toHaveBeenCalledTimes(2)

    await deviceStore().carryOut(removingAccountData)
    await tab.settled()
    expect(tab.connected()).toBeUndefined()
    expect(heard).toHaveBeenCalledTimes(3)
  })

  it('D3: is the same object for as long as nothing of it changes, whatever is saved meanwhile, so nothing that shows it is drawn again', async () => {
    await deviceStore().carryOut(connecting(ANNA))
    const before = deviceStore().connected()
    const tab = await otherTab()
    const shown = tab.connected()

    deviceStore().change(save('a'))
    await deviceStore().carryOut(connecting(ANNA))
    await tab.settled()

    expect(deviceStore().connected()).toBe(before)
    expect(tab.connected()).toBe(shown)
  })

  it('D3: listeners are told when it changes, and not when a step leaves it as it was', async () => {
    await deviceStore().carryOut(connecting(ANNA))
    const told = vi.fn()
    deviceStore().subscribe(told)

    await deviceStore().carryOut(connecting(ANNA))
    expect(told).not.toHaveBeenCalled()

    await deviceStore().carryOut(sessionEnds)
    expect(told).toHaveBeenCalledTimes(1)
    expect(deviceStore().connected()).toMatchObject({ session: 'ended' })
  })

  it('D8: a store that runs from memory shows no account: it can remember none', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })
    await startAgain()
    expect(deviceStore().connected()).toBeUndefined()
  })
})

describe('telling of a change that this tab made', () => {
  it('Y1: whoever listens is told after every change of this tab, once it is stored', async () => {
    /** What IndexedDB holds at the moment the listener is told, read as a sync run reads it. */
    const told = vi.fn(() => deviceStore().carryOut(({ held }) => ({ changes: [], answer: [...held.keys()] })))
    deviceStore().whenChanged(told)

    deviceStore().change(save('a'))
    expect(told).not.toHaveBeenCalled()
    await deviceStore().settled()
    deviceStore().change(removing(exercise('a'), NOW))
    await deviceStore().settled()

    expect(told).toHaveBeenCalledTimes(2)
    expect(await told.mock.results[0].value).toEqual(['exercise/a'])
    expect(await told.mock.results[1].value).toEqual([])
  })

  it('Y1: is not told of another tab’s change, which that tab tells of itself, nor of a step of a sync run', async () => {
    const tab = await otherTab()
    const [here, there] = [vi.fn(), vi.fn()]
    deviceStore().whenChanged(here)
    tab.whenChanged(there)

    tab.change(save('a'))
    await tab.settled()
    await deviceStore().carryOut(({ remembered }) => ({ changes: [], remembered: { ...remembered, arrival: 4 }, answer: undefined }))
    await deviceStore().settled()

    expect(here).not.toHaveBeenCalled()
    expect(there).toHaveBeenCalledTimes(1)
  })

  it('Y1: who has stopped listening is told no more', async () => {
    const told = vi.fn()
    const stop = deviceStore().whenChanged(told)
    stop()

    deviceStore().change(save('a'))
    await deviceStore().settled()

    expect(told).not.toHaveBeenCalled()
  })

  it('D8: nobody is told of a change that could not be stored: no run could send it', async () => {
    const told = vi.fn()
    deviceStore().whenChanged(told)
    vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
      throw new DOMException('No room', 'QuotaExceededError')
    })

    deviceStore().change(save('a'))
    await deviceStore().settled()

    expect(deviceStore().mode()).toBe('memory')
    expect(told).not.toHaveBeenCalled()
  })
})

describe("asking the browser to keep the app's data", () => {
  const browserThatCanKeep = (answer: Promise<boolean>) => {
    const persist = vi.fn(() => answer)
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { storage: { persist } }))
    return persist
  }

  it("D9: is done after the user's first own save of a visit, once, and never before a save", async () => {
    const persist = browserThatCanKeep(Promise.resolve(true))
    await startAgain()
    deviceStore().change(removing(exercise('a'), NOW))
    await deviceStore().settled()
    expect(persist).not.toHaveBeenCalled()
    deviceStore().saved()
    expect(persist).toHaveBeenCalledTimes(1)
    deviceStore().saved()
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('D9: ignores the answer, also when the browser fails to give one', async () => {
    const persist = browserThatCanKeep(Promise.reject(new Error('not allowed')))
    deviceStore().saved()
    await Promise.resolve()
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('D9: is left out without a word in a browser that cannot be asked', () => {
    expect(navigator.storage).toBeUndefined()
    expect(() => deviceStore().saved()).not.toThrow()
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { storage: {} }))
    expect(() => createDeviceStore().saved()).not.toThrow()
  })
})
