import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { newExerciseId } from '../../editor/sheet'
import { useExercises } from '../../exercise/store'
import { deviceStore } from '../../store/deviceStore'
import { UNOPENED } from '../../store/editing'
import { contentAt, heldAt } from '../../store/held'
import { elsewhere, own, routine as named, store, stored, storedOwn, storeOwn, unheard, whenStored } from '../../test/routines'
import { inIndexedDB, startAgain, storeAsItIs } from '../../test/tabs'
import { foundItems, newRoutineId, type Routine } from '../model'
import { listedRoutines, type RoutineStore, routinesOf, useRoutines } from '../store'

// What the stores do with a routine depends on its id and on the exercises its items point at, so that is
// all a routine is given here: its name is its id, and each item is numbered and has the same tempo.
const routine = (id: string, ...exerciseIds: string[]): Routine =>
  named(id, id, ...exerciseIds.map((exerciseId, i) => ({ id: `${id}-${i}`, exerciseId, tempo: 60 })))

/** Both stores in one component, in the order the app shell calls them. */
const stores = () => renderHook(() => ({ exercises: useExercises(), routines: useRoutines() })).result

/** The ids of a routine's items that are shown: those whose exercise is found. */
const shownItems = (app: ReturnType<typeof stores>, routineId: string) => {
  const found = app.current.routines.find(routineId)
  return found ? foundItems(found, app.current.exercises.find).map(({ item }) => item.id) : undefined
}

/** The record of a routine as the app's store holds it. The same object for as long as nothing wrote to it. */
const recordOf = (routineId: string) => heldAt(deviceStore().records(), { kind: 'routine', id: routineId })

/** The records of a kind as IndexedDB holds them, each as its id and what it shows. */
const inIndexedDBOf = async (kind: string) =>
  (await inIndexedDB()).records.flatMap((record) => {
    const { kind: itsKind, id, doc } = record as { kind: string; id: string; doc: unknown }
    return itsKind === kind ? [[id, doc]] : []
  })

afterEach(() => vi.restoreAllMocks())

describe('the exercises and the routines, kept in the device store', () => {
  // Before the device store the two lists were written under two keys of localStorage, and a test pinned
  // that the exercises were written first. Rule D3 takes its place: a change is one record, at once.
  it('D3: have a change at once, write it to IndexedDB as one record each, and still have it when the app starts again', async () => {
    const app = stores()
    act(() => {
      app.current.exercises.save(own('own-1', 'Own'))
      app.current.routines.save(routine('r1', 'own-1', 'shuffle'), UNOPENED)
    })
    expect(app.current.exercises.ownThere).toEqual([own('own-1', 'Own')])
    expect(app.current.routines.routines).toEqual([routine('r1', 'own-1', 'shuffle')])
    await whenStored()
    expect(await inIndexedDBOf('exercise')).toEqual([['own-1', own('own-1', 'Own')]])
    expect(await inIndexedDBOf('routine')).toEqual([['r1', routine('r1', 'own-1', 'shuffle')]])
    await startAgain()
    const again = stores()
    expect(again.current.exercises.ownThere).toEqual([own('own-1', 'Own')])
    expect(again.current.routines.routines).toEqual([routine('r1', 'own-1', 'shuffle')])
  })

  // Before rule E2 an item whose exercise was not in the store was dropped from its routine, which was
  // written back without it. Now it is only hidden, and nothing is written because of it.
  it('E2: keep an item whose exercise is not in the store: it is hidden, and its routine is not written', async () => {
    store(routine('r1', 'own-1', 'shuffle'))
    const before = recordOf('r1')
    const app = stores()
    expect(app.current.exercises.ownThere).toEqual([])
    expect(app.current.routines.routines).toEqual([routine('r1', 'own-1', 'shuffle')])
    expect(shownItems(app, 'r1')).toEqual(['r1-1'])
    await whenStored()
    expect(recordOf('r1')).toBe(before)
    expect(await inIndexedDBOf('routine')).toEqual([['r1', routine('r1', 'own-1', 'shuffle')]])
  })

  it('E3: delete only the exercise when an exercise is deleted: no routine is written, and its items are hidden', async () => {
    storeOwn(own('own-1', 'Own'))
    store(routine('r1', 'own-1', 'shuffle'), routine('r2', 'own-1'))
    const before = [recordOf('r1'), recordOf('r2')]
    const app = stores()
    act(() => app.current.exercises.remove('own-1'))
    expect(app.current.exercises.ownThere).toEqual([])
    expect([shownItems(app, 'r1'), shownItems(app, 'r2')]).toEqual([['r1-1'], []])
    await whenStored()
    expect(recordOf('r1')).toBe(before[0])
    expect(recordOf('r2')).toBe(before[1])
    expect(await inIndexedDBOf('routine')).toEqual([
      ['r1', routine('r1', 'own-1', 'shuffle')],
      ['r2', routine('r2', 'own-1')],
    ])
  })

  // Before rule E4 a Save stored the routine as it was handed in, and the items whose exercise was missing
  // were dropped by a second write, after the change was shown: an item saved in the same go as its
  // exercise was kept whichever came first. Now the one write of the Save decides.
  it('E4: store the items of a saved routine whose exercise is there at that moment, and drop the others in the same write', async () => {
    storeOwn(own('own-1', 'Own'))
    const app = stores()
    act(() => {
      app.current.routines.save(routine('r1', 'own-1', 'own-2', 'shuffle', 'gone'), UNOPENED)
      // Saved a moment too late for its item.
      app.current.exercises.save(own('own-2', 'Later'))
    })
    const kept = {
      id: 'r1',
      name: 'r1',
      items: [
        { id: 'r1-0', exerciseId: 'own-1', tempo: 60 },
        { id: 'r1-2', exerciseId: 'shuffle', tempo: 60 },
      ],
    }
    expect(app.current.routines.routines).toEqual([kept])
    await whenStored()
    expect(stored()).toEqual([kept])
    expect(await inIndexedDBOf('routine')).toEqual([['r1', kept]])
  })

  it('E5: have the items of an exercise that comes back, in every routine that was not saved since', async () => {
    storeOwn(own('own-1', 'Own'))
    store(routine('r1', 'own-1', 'shuffle'), routine('r2', 'own-1', 'shuffle'))
    const app = stores()
    act(() => app.current.exercises.remove('own-1'))
    expect([shownItems(app, 'r1'), shownItems(app, 'r2')]).toEqual([['r1-1'], ['r2-1']])
    // The second routine is saved while the exercise is away.
    act(() => app.current.routines.save(app.current.routines.routines[1], UNOPENED))
    // The exercise is put back under its id, as a sync run will when the account's version returns.
    await elsewhere(() => storeOwn(own('own-1', 'Own')))
    expect([shownItems(app, 'r1'), shownItems(app, 'r2')]).toEqual([['r1-0', 'r1-1'], ['r2-1']])
    expect(stored()).toEqual([routine('r1', 'own-1', 'shuffle'), { id: 'r2', name: 'r2', items: [{ id: 'r2-1', exerciseId: 'shuffle', tempo: 60 }] }])
  })

  describe('with an exercise this version of the app cannot read', () => {
    const newer = { exercise: { id: 'own-1', title: 'From a newer version', bars: [] } }
    const withNewer = async () => {
      await storeAsItIs({ kind: 'exercise', id: 'own-1', arrival: 0, state: 'unsent', doc: newer, savedAt: 1, base: null })
      await storeAsItIs({ kind: 'routine', id: 'r1', arrival: 0, state: 'unsent', doc: routine('r1', 'own-1', 'shuffle'), savedAt: 1, base: null })
      await startAgain()
      return stores()
    }

    it('D10: do not show it, and keep the items that point at it', async () => {
      const app = await withNewer()
      expect(app.current.exercises.ownThere).toEqual([])
      expect(app.current.exercises.find('own-1')).toBeUndefined()
      expect(app.current.routines.routines).toEqual([routine('r1', 'own-1', 'shuffle')])
      await whenStored()
      expect(await inIndexedDBOf('exercise')).toEqual([['own-1', newer]])
    })

    const mine = own('own-1', 'Mine')
    const swapped = (account: object | null, setAside: unknown) => ({ state: 'swapped', account, swap: { doc: setAside, savedAt: 2 } })
    const unreadable: Array<[string, object]> = [
      ['its content cannot be read', { state: 'unsent', doc: newer, savedAt: 1, base: null }],
      ['its record cannot be read as a whole', { state: 'archived', theirs: newer }],
      ['it is swapped, and the account’s version cannot be read', swapped({ version: 3, doc: newer, savedAt: 1 }, mine)],
      ['it is swapped with no account’s version, and what is set aside cannot be read', swapped(null, newer)],
      ['it is swapped, the account has deleted it, and what is set aside cannot be read', swapped({ version: 3, doc: null, savedAt: 1 }, newer)],
    ]

    it.each(unreadable)('E4: keep the items that point at it when their routine is saved: the exercise is there, only not shown: %s', async (_, record) => {
      await storeAsItIs({ kind: 'exercise', id: 'own-1', arrival: 0, ...record })
      await startAgain()
      const app = stores()
      act(() => app.current.routines.save(routine('r1', 'own-1', 'shuffle'), UNOPENED))

      // At once, and as it is stored.
      expect(app.current.routines.routines).toEqual([routine('r1', 'own-1', 'shuffle')])
      expect(shownItems(app, 'r1')).toEqual(['r1-1'])
      await whenStored()
      expect(await inIndexedDBOf('routine')).toEqual([['r1', routine('r1', 'own-1', 'shuffle')]])
    })

    it('E4: keep them also when only IndexedDB knows by then that it is there', async () => {
      const app = stores()
      await whenStored()
      await storeAsItIs({ kind: 'exercise', id: 'own-1', arrival: 0, state: 'archived' })
      act(() => app.current.routines.save(routine('r1', 'own-1', 'shuffle'), UNOPENED))
      await whenStored()
      expect(app.current.routines.routines).toEqual([routine('r1', 'own-1', 'shuffle')])
    })

    it('E4: drop those of a swapped exercise with no account’s version that it can read: that one is not there', async () => {
      await storeAsItIs({ kind: 'exercise', id: 'own-1', arrival: 0, ...swapped(null, mine) })
      await startAgain()
      const app = stores()
      act(() => app.current.routines.save(routine('r1', 'own-1', 'shuffle'), UNOPENED))
      expect(app.current.routines.routines[0].items.map((item) => item.exerciseId)).toEqual(['shuffle'])
    })
  })

  it('show no record whose content names another id than the one it is stored under', () => {
    deviceStore().change(() => [
      [
        { kind: 'exercise', id: 'own-1' },
        { kind: 'exercise', id: 'own-1', arrival: 0, state: 'unsent', doc: own('own-2', 'Under another id'), savedAt: 1, base: null },
      ],
      [
        { kind: 'routine', id: 'r1' },
        { kind: 'routine', id: 'r1', arrival: 0, state: 'unsent', doc: routine('r2'), savedAt: 1, base: null },
      ],
    ])
    const app = stores()
    expect(app.current.exercises.ownThere).toEqual([])
    expect(app.current.routines.routines).toEqual([])
  })

  it('list the exercises and the routines in the order of their ids, whenever each was saved', () => {
    const app = stores()
    act(() => {
      app.current.exercises.save(own('own-2', 'Second'))
      app.current.exercises.save(own('own-1', 'First'))
      app.current.routines.save(routine('r2'), UNOPENED)
      app.current.routines.save(routine('r1'), UNOPENED)
      app.current.exercises.save(own('own-2', 'Second, saved again'))
    })
    expect(app.current.exercises.ownThere.map((o) => o.exercise.title)).toEqual(['First', 'Second, saved again'])
    expect(app.current.routines.routines.map((r) => r.id)).toEqual(['r1', 'r2'])
  })

  it('E1: list in the order things were made in, also when exercises with old ids, which are the time alone, and with new ones are mixed', () => {
    /** The id that `make` gives at that moment. */
    const madeAt = (time: number, make: () => string) => {
      vi.spyOn(Date, 'now').mockReturnValue(time)
      return make()
    }
    const oldExerciseId = () => `own-${Date.now().toString(36)}`
    const exerciseIds = [madeAt(1_798_000_000_000, oldExerciseId), madeAt(1_798_000_000_001, newExerciseId), madeAt(1_798_000_050_000, oldExerciseId), madeAt(1_798_100_000_000, newExerciseId)]
    const routineIds = [madeAt(1_798_000_000_000, newRoutineId), madeAt(1_798_000_000_001, newRoutineId), madeAt(1_798_100_000_000, newRoutineId)]
    const app = stores()
    // Saved in another order than they were made in.
    act(() => {
      for (const i of [2, 0, 3, 1]) app.current.exercises.save(own(exerciseIds[i], `Exercise ${i}`))
      for (const i of [1, 2, 0]) app.current.routines.save(routine(routineIds[i]), UNOPENED)
    })
    expect(app.current.exercises.ownThere.map((o) => o.exercise.title)).toEqual(['Exercise 0', 'Exercise 1', 'Exercise 2', 'Exercise 3'])
    expect(app.current.routines.routines.map((r) => r.id)).toEqual(routineIds)
  })

  it('D3: hand out the same exercise and the same routine for as long as it does not change, so nothing that shows it is drawn again', async () => {
    storeOwn(own('own-1', 'Own'), own('own-2', 'Other'))
    store({ ...routine('r1', 'shuffle'), keepRunning: false }, routine('r2', 'shuffle'))
    const app = stores()
    const before = { own: app.current.exercises.ownThere, routines: app.current.routines.routines }
    // A change to another routine, and one that changes nothing.
    act(() => app.current.routines.setKeepRunning('r2', false))
    act(() => app.current.routines.setKeepRunning('r1', false))
    await whenStored()
    expect(app.current.exercises.ownThere[0]).toBe(before.own[0])
    expect(app.current.exercises.ownThere[1]).toBe(before.own[1])
    expect(app.current.routines.routines[0]).toBe(before.routines[0])
    expect(app.current.routines.routines[1]).toEqual({ ...routine('r2', 'shuffle'), keepRunning: false })
  })

  it('D4: have a change that another tab made, without a reload', async () => {
    const app = stores()
    await elsewhere(() => {
      storeOwn(own('own-1', 'From the other tab'))
      store({ ...routine('r1', 'own-1'), keepRunning: false })
    })
    expect(app.current.exercises.ownThere).toEqual([own('own-1', 'From the other tab')])
    expect(app.current.routines.routines).toEqual([{ ...routine('r1', 'own-1'), keepRunning: false }])
  })

  it('D9: ask the browser to keep the data after a save of an exercise or a routine, and after nothing else', () => {
    const saved = vi.spyOn(deviceStore(), 'saved')
    store(routine('r1', 'shuffle'))
    storeOwn(own('own-1', 'Own'))
    const app = stores()
    act(() => {
      app.current.routines.setKeepRunning('r1', false)
      app.current.exercises.remove('own-1')
      app.current.routines.remove('r1')
    })
    expect(saved).not.toHaveBeenCalled()
    act(() => app.current.exercises.save(own('own-1', 'Own')))
    expect(saved).toHaveBeenCalledTimes(1)
    act(() => app.current.routines.save(routine('r1'), UNOPENED))
    expect(saved).toHaveBeenCalledTimes(2)
  })
})

describe('a swapped routine', () => {
  const key = { kind: 'routine', id: 'r1' } as const
  const swappedWith = (account: { version: number; doc: Routine | null; savedAt: number } | null) =>
    act(() => deviceStore().change(() => [[key, { ...key, arrival: 4, state: 'swapped', account, swap: { doc: routine('r1', 'paradiddle'), savedAt: 2 } }]]))

  it("W3: is listed for the catalog under the account's version, with its Keep running, and says that its tile carries the mark", () => {
    const app = stores()
    swappedWith({ version: 3, doc: routine('r1', 'shuffle'), savedAt: 1 })
    act(() => app.current.routines.setKeepRunning('r1', false))

    expect(app.current.routines.listed).toEqual([{ routine: { ...routine('r1', 'shuffle'), keepRunning: false }, swap: 'beside' }])
    expect(app.current.routines.routines).toEqual([{ ...routine('r1', 'shuffle'), keepRunning: false }])
    expect(app.current.routines.listed[0].routine).toBe(app.current.routines.routines[0])
  })

  it.each([
    ["the account's version is a deleted one", { version: 3, doc: null, savedAt: 1 }],
    ['the account has no trace of it', null],
  ])("W2: with no account's version is listed for the catalog only, under the swap: %s", (_, account) => {
    const app = stores()
    swappedWith(account)
    act(() => app.current.routines.save(routine('r2'), UNOPENED))

    expect(app.current.routines.listed).toEqual([{ routine: routine('r1', 'paradiddle'), swap: 'alone' }, { routine: routine('r2') }])
    expect(app.current.routines.routines).toEqual([routine('r2')])
    expect(app.current.routines.find('r1')).toBeUndefined()
  })

  it('a record whose content names another id than its own is not listed', () => {
    const misnamed = new Map([['routine/r1', { ...key, arrival: 0, state: 'unsent', doc: routine('r9'), savedAt: 1, base: null } as const]])
    expect(listedRoutines(misnamed)).toEqual([])
    expect(routinesOf(misnamed)).toEqual([])
  })
})

describe('Keep running', () => {
  it('E6: is stored beside the routine, in a record of its own, and never in the routine', async () => {
    store(routine('r1', 'shuffle'), routine('r2', 'shuffle'))
    const app = stores()
    const before = heldAt(deviceStore().records(), { kind: 'routine', id: 'r1' })
    act(() => app.current.routines.setKeepRunning('r1', false))
    expect(app.current.routines.routines).toEqual([{ ...routine('r1', 'shuffle'), keepRunning: false }, routine('r2', 'shuffle')])
    // The routine itself is not saved by it: it is the record it was.
    expect(heldAt(deviceStore().records(), { kind: 'routine', id: 'r1' })).toBe(before)
    await whenStored()
    expect(await inIndexedDBOf('routine')).toEqual([
      ['r1', routine('r1', 'shuffle')],
      ['r2', routine('r2', 'shuffle')],
    ])
    expect(await inIndexedDBOf('routine-prefs')).toEqual([['r1', { keepRunning: false }]])
  })

  it('E6: is on for a routine without a record of it, and a toggle back to on is stored like one to off', () => {
    store(routine('r1', 'shuffle'))
    const app = stores()
    expect(app.current.routines.routines[0].keepRunning).toBeUndefined()
    act(() => app.current.routines.setKeepRunning('r1', false))
    act(() => app.current.routines.setKeepRunning('r1', true))
    expect(app.current.routines.routines).toEqual([{ ...routine('r1', 'shuffle'), keepRunning: true }])
  })

  it('D10: stays when its routine is deleted from an edit state that was open when the routine could no longer be read: that stays too', async () => {
    const app = stores()
    await storeAsItIs({ kind: 'routine', id: 'r1', arrival: 0, state: 'archived' })
    await storeAsItIs({ kind: 'routine-prefs', id: 'r1', arrival: 0, state: 'unsent', doc: { keepRunning: false }, savedAt: 1, base: null })
    await startAgain()
    act(() => app.current.routines.remove('r1'))
    await whenStored()
    expect(await inIndexedDBOf('routine-prefs')).toEqual([['r1', { keepRunning: false }]])
  })

  it('E6: stays as it is when its routine is saved: the routine handed in may be older than the last toggle', () => {
    store({ ...routine('r1', 'shuffle'), keepRunning: false })
    const app = stores()
    act(() => app.current.routines.save({ ...routine('r1', 'paradiddle'), keepRunning: true }, UNOPENED))
    expect(app.current.routines.routines).toEqual([{ ...routine('r1', 'paradiddle'), keepRunning: false }])
    expect(contentAt(deviceStore().records(), 'routine', 'r1')).toEqual(routine('r1', 'paradiddle'))
  })

  it('E6: goes with its routine when that is deleted', async () => {
    store({ ...routine('r1', 'shuffle'), keepRunning: false }, { ...routine('r2', 'shuffle'), keepRunning: false })
    const app = stores()
    act(() => app.current.routines.remove('r1'))
    expect(app.current.routines.routines).toEqual([{ ...routine('r2', 'shuffle'), keepRunning: false }])
    await whenStored()
    expect(await inIndexedDBOf('routine-prefs')).toEqual([['r2', { keepRunning: false }]])
  })

  it('E6: does nothing when it is toggled for a routine that is no longer there', async () => {
    store(routine('r1', 'shuffle'))
    const app = stores()
    act(() => app.current.routines.setKeepRunning('r9', false))
    // Also not for one that another tab has deleted and this tab still shows.
    await unheard(() => store())
    act(() => app.current.routines.setKeepRunning('r1', false))
    await whenStored()
    expect(app.current.routines.routines).toEqual([])
    expect(await inIndexedDBOf('routine-prefs')).toEqual([])
  })
})

// Before the device store a tab that was behind was one that had not got a `storage` event yet, and a
// change was made to the list as localStorage had it. Rule D11 takes that over: every change is made to
// the records as IndexedDB holds them, in the transaction that writes it.
describe('a change to the routines, made while another tab has stored routines that this tab has not heard of yet', () => {
  /** This tab starts with one routine; another tab then stores a second one, and this tab does not hear of it. */
  const behindAnotherTab = async () => {
    store(routine('r1', 'shuffle'))
    const app = stores()
    await unheard(() => store(routine('r1', 'shuffle'), routine('r2', 'shuffle', 'paradiddle')))
    expect(app.current.routines.routines).toEqual([routine('r1', 'shuffle')])
    return app
  }

  it('D11: keeps the routine the other tab saved when Keep running is toggled here', async () => {
    const app = await behindAnotherTab()
    act(() => app.current.routines.setKeepRunning('r1', false))
    // At once this tab shows its own change, and the rest as it last saw it.
    expect(app.current.routines.routines).toEqual([{ ...routine('r1', 'shuffle'), keepRunning: false }])
    await whenStored()
    const both = [{ ...routine('r1', 'shuffle'), keepRunning: false }, routine('r2', 'shuffle', 'paradiddle')]
    expect(stored()).toEqual(both)
    expect(app.current.routines.routines).toEqual(both)
    await startAgain()
    expect(stored()).toEqual(both)
  })

  it.each<[string, (routines: RoutineStore) => void, Routine[]]>([
    ['saving a new routine', (routines) => routines.save(routine('r3'), UNOPENED), [routine('r1', 'shuffle'), routine('r2', 'shuffle', 'paradiddle'), routine('r3')]],
    ['saving a stored routine', (routines) => routines.save(routine('r1', 'paradiddle'), UNOPENED), [routine('r1', 'paradiddle'), routine('r2', 'shuffle', 'paradiddle')]],
    ['deleting a routine', (routines) => routines.remove('r1'), [routine('r2', 'shuffle', 'paradiddle')]],
  ])('D11: is made to the routines as IndexedDB holds them at that moment: %s', async (_, change, after) => {
    const app = await behindAnotherTab()
    act(() => change(app.current.routines))
    await whenStored()
    expect(stored()).toEqual(after)
    expect(app.current.routines.routines).toEqual(after)
    await startAgain()
    expect(stored()).toEqual(after)
  })

  it('D11: keeps every change of several made in one go', async () => {
    const app = await behindAnotherTab()
    act(() => {
      app.current.routines.save(routine('r3'), UNOPENED)
      app.current.routines.setKeepRunning('r1', false)
      app.current.routines.setKeepRunning('r2', false)
    })
    await whenStored()
    // Also the one to the routine this tab had not heard of: where it is stored, that routine is there.
    expect(stored()).toEqual([{ ...routine('r1', 'shuffle'), keepRunning: false }, { ...routine('r2', 'shuffle', 'paradiddle'), keepRunning: false }, routine('r3')])
  })

  it('D11: keeps an exercise and a routine with an item of it that are saved in one go, and what the other tab stored', async () => {
    const app = await behindAnotherTab()
    act(() => {
      app.current.exercises.save(own('own-1', 'Own'))
      app.current.routines.save(routine('r3', 'own-1'), UNOPENED)
    })
    await whenStored()
    expect(stored()).toEqual([routine('r1', 'shuffle'), routine('r2', 'shuffle', 'paradiddle'), routine('r3', 'own-1')])
    expect(storedOwn()).toEqual([own('own-1', 'Own')])
  })

  // Before rule E4 this pinned that the drop of missing items, which followed every change, dropped no
  // item that only this tab was missing the exercise of. The drop is the Save's own now, and is decided the
  // same way: where it is written.
  it('E4: a Save drops the items whose exercise is not there as IndexedDB holds the records, not as this tab last saw them', async () => {
    storeOwn(own('own-1', 'Here, deleted elsewhere'))
    const app = stores()
    // Another tab deletes one exercise and stores another, and this tab has not heard of either.
    await unheard(() => storeOwn(own('own-2', 'Stored elsewhere')))
    act(() => app.current.routines.save(routine('r1', 'own-1', 'own-2', 'shuffle'), UNOPENED))
    // At once this tab stores what it knows of.
    expect(app.current.routines.routines[0].items.map((item) => item.exerciseId)).toEqual(['own-1', 'shuffle'])
    await whenStored()
    const kept = [
      { id: 'r1-1', exerciseId: 'own-2', tempo: 60 },
      { id: 'r1-2', exerciseId: 'shuffle', tempo: 60 },
    ]
    expect(app.current.routines.routines).toEqual([{ id: 'r1', name: 'r1', items: kept }])
    expect(app.current.exercises.ownThere).toEqual([own('own-2', 'Stored elsewhere')])
    expect(await inIndexedDBOf('routine')).toEqual([['r1', { id: 'r1', name: 'r1', items: kept }]])
  })
})

describe('a Save from an edit state that has no unsaved changes', () => {
  const unchanged = { opened: { arrival: 0 }, changed: false }

  it('Y17: stores nothing for a routine that is there and whose exercises are all there', async () => {
    const app = stores()
    act(() => app.current.routines.save(routine('r1', 'shuffle'), UNOPENED))
    const before = recordOf('r1')

    act(() => void app.current.routines.save({ ...routine('r1', 'shuffle'), name: 'What edit state shows' }, unchanged))

    expect(recordOf('r1')).toBe(before)
  })

  /** A stored routine with an item whose exercise has been deleted since. */
  function withAnItemWhoseExerciseIsGone() {
    const app = stores()
    act(() => {
      app.current.exercises.save(own('own-1', 'Own'))
      app.current.routines.save(routine('r1', 'own-1', 'shuffle'), UNOPENED)
    })
    act(() => app.current.exercises.remove('own-1'))
    return app
  }

  it('Y17: drops no item whose exercise is not there: nothing is stored, so the routine holds what it held', async () => {
    const app = withAnItemWhoseExerciseIsGone()
    const before = recordOf('r1')

    act(() => void app.current.routines.save(routine('r1', 'own-1', 'shuffle'), unchanged))

    expect(recordOf('r1')).toBe(before)
    expect(stored()).toEqual([routine('r1', 'own-1', 'shuffle')])
  })

  it('E4: the same Save with a change stores the items whose exercise is there at that moment, and no others', async () => {
    const app = withAnItemWhoseExerciseIsGone()

    act(() => void app.current.routines.save({ ...routine('r1', 'own-1', 'shuffle'), name: 'Renamed' }, { ...unchanged, changed: true }))

    expect(stored()).toEqual([{ id: 'r1', name: 'Renamed', items: [{ id: 'r1-1', exerciseId: 'shuffle', tempo: 60 }] }])
  })

  it('Y17: stores a routine that is not there yet', async () => {
    const app = stores()

    act(() => void app.current.routines.save(routine('r1', 'shuffle'), { opened: null, changed: false }))

    expect(app.current.routines.routines).toEqual([routine('r1', 'shuffle')])
  })

  it('Y12: a Save gives what edit state remembers of the routine from then on', async () => {
    const app = stores()
    let remembered: unknown
    act(() => void (remembered = app.current.routines.save(routine('r1', 'shuffle'), UNOPENED)))
    expect(remembered).toEqual({ arrival: 0 })
  })
})
