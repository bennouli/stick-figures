import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useExercises } from '../../exercise/store'
import { deviceStore } from '../../store/deviceStore'
import { contentAt, heldAt } from '../../store/held'
import { elsewhere, own, routine as named, store, stored, storedOwn, storeOwn, unheard, whenStored } from '../../test/routines'
import { inIndexedDB, startAgain, storeAsItIs } from '../../test/tabs'
import type { Routine } from '../model'
import { type RoutineStore, useRoutines } from '../store'

// What the stores do with a routine depends on its id and on the exercises its items point at, so that is
// all a routine is given here: its name is its id, and each item is numbered and has the same tempo.
const routine = (id: string, ...exerciseIds: string[]): Routine =>
  named(id, id, ...exerciseIds.map((exerciseId, i) => ({ id: `${id}-${i}`, exerciseId, tempo: 60 })))

/** Both stores in one component, in the order the app shell calls them. */
const stores = () => renderHook(() => ({ exercises: useExercises(), routines: useRoutines() })).result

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
      app.current.routines.save(routine('r1', 'own-1', 'shuffle'))
    })
    expect(app.current.exercises.own).toEqual([own('own-1', 'Own')])
    expect(app.current.routines.routines).toEqual([routine('r1', 'own-1', 'shuffle')])
    await whenStored()
    expect(await inIndexedDBOf('exercise')).toEqual([['own-1', own('own-1', 'Own')]])
    expect(await inIndexedDBOf('routine')).toEqual([['r1', routine('r1', 'own-1', 'shuffle')]])
    await startAgain()
    const again = stores()
    expect(again.current.exercises.own).toEqual([own('own-1', 'Own')])
    expect(again.current.routines.routines).toEqual([routine('r1', 'own-1', 'shuffle')])
  })

  it('keep an item that is saved in the same go as its exercise: the item is looked at once both are in the store', async () => {
    const app = stores()
    act(() => {
      app.current.routines.save(routine('r1', 'own-1', 'shuffle'))
      app.current.exercises.save(own('own-1', 'Own'))
    })
    expect(app.current.routines.routines).toEqual([routine('r1', 'own-1', 'shuffle')])
    await whenStored()
    expect(stored()).toEqual([routine('r1', 'own-1', 'shuffle')])
    expect(await inIndexedDBOf('routine')).toEqual([['r1', routine('r1', 'own-1', 'shuffle')]])
  })

  it('drop an item whose exercise is not in the store, and write its routine back without it', async () => {
    store(routine('r1', 'own-1', 'shuffle'))
    const app = stores()
    const without = { id: 'r1', name: 'r1', items: [{ id: 'r1-1', exerciseId: 'shuffle', tempo: 60 }] }
    expect(app.current.exercises.own).toEqual([])
    expect(app.current.routines.routines).toEqual([without])
    await whenStored()
    expect(await inIndexedDBOf('routine')).toEqual([['r1', without]])
  })

  it('D10: do not show an exercise this version of the app cannot read, and keep the items that point at it', async () => {
    const newer = { exercise: { id: 'own-1', title: 'From a newer version', bars: [] } }
    await storeAsItIs({ kind: 'exercise', id: 'own-1', arrival: 0, state: 'unsent', doc: newer, savedAt: 1, base: null })
    await storeAsItIs({ kind: 'routine', id: 'r1', arrival: 0, state: 'unsent', doc: routine('r1', 'own-1', 'shuffle'), savedAt: 1, base: null })
    await startAgain()
    const app = stores()
    expect(app.current.exercises.own).toEqual([])
    expect(app.current.exercises.find('own-1')).toBeUndefined()
    expect(app.current.routines.routines).toEqual([routine('r1', 'own-1', 'shuffle')])
    await whenStored()
    expect(await inIndexedDBOf('exercise')).toEqual([['own-1', newer]])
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
    expect(app.current.exercises.own).toEqual([])
    expect(app.current.routines.routines).toEqual([])
  })

  it('list the exercises and the routines in the order of their ids, whenever each was saved', () => {
    const app = stores()
    act(() => {
      app.current.exercises.save(own('own-2', 'Second'))
      app.current.exercises.save(own('own-1', 'First'))
      app.current.routines.save(routine('r2'))
      app.current.routines.save(routine('r1'))
      app.current.exercises.save(own('own-2', 'Second, saved again'))
    })
    expect(app.current.exercises.own.map((o) => o.exercise.title)).toEqual(['First', 'Second, saved again'])
    expect(app.current.routines.routines.map((r) => r.id)).toEqual(['r1', 'r2'])
  })

  it('D3: hand out the same exercise and the same routine for as long as it does not change, so nothing that shows it is drawn again', async () => {
    storeOwn(own('own-1', 'Own'), own('own-2', 'Other'))
    store({ ...routine('r1', 'shuffle'), keepRunning: false }, routine('r2', 'shuffle'))
    const app = stores()
    const before = { own: app.current.exercises.own, routines: app.current.routines.routines }
    // A change to another routine, and one that changes nothing.
    act(() => app.current.routines.setKeepRunning('r2', false))
    act(() => app.current.routines.setKeepRunning('r1', false))
    await whenStored()
    expect(app.current.exercises.own[0]).toBe(before.own[0])
    expect(app.current.exercises.own[1]).toBe(before.own[1])
    expect(app.current.routines.routines[0]).toBe(before.routines[0])
    expect(app.current.routines.routines[1]).toEqual({ ...routine('r2', 'shuffle'), keepRunning: false })
  })

  it('D4: have a change that another tab made, without a reload', async () => {
    const app = stores()
    await elsewhere(() => {
      storeOwn(own('own-1', 'From the other tab'))
      store({ ...routine('r1', 'own-1'), keepRunning: false })
    })
    expect(app.current.exercises.own).toEqual([own('own-1', 'From the other tab')])
    expect(app.current.routines.routines).toEqual([{ ...routine('r1', 'own-1'), keepRunning: false }])
  })

  it('D9: ask the browser to keep the data after a save of an exercise or a routine, and after nothing else', () => {
    const saved = vi.spyOn(deviceStore(), 'saved')
    store(routine('r1', 'shuffle'))
    storeOwn(own('own-1', 'Own'))
    const app = stores()
    act(() => {
      app.current.routines.setKeepRunning('r1', false)
      app.current.routines.removeExercise('shuffle')
      app.current.exercises.remove('own-1')
      app.current.routines.remove('r1')
    })
    expect(saved).not.toHaveBeenCalled()
    act(() => app.current.exercises.save(own('own-1', 'Own')))
    expect(saved).toHaveBeenCalledTimes(1)
    act(() => app.current.routines.save(routine('r1')))
    expect(saved).toHaveBeenCalledTimes(2)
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

  it('E6: stays as it is when its routine is saved: the routine handed in may be older than the last toggle', () => {
    store({ ...routine('r1', 'shuffle'), keepRunning: false })
    const app = stores()
    act(() => app.current.routines.save({ ...routine('r1', 'paradiddle'), keepRunning: true }))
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
    ['saving a new routine', (routines) => routines.save(routine('r3')), [routine('r1', 'shuffle'), routine('r2', 'shuffle', 'paradiddle'), routine('r3')]],
    ['saving a stored routine', (routines) => routines.save(routine('r1', 'paradiddle')), [routine('r1', 'paradiddle'), routine('r2', 'shuffle', 'paradiddle')]],
    ['deleting a routine', (routines) => routines.remove('r1'), [routine('r2', 'shuffle', 'paradiddle')]],
    [
      'taking an exercise out of every routine',
      (routines) => routines.removeExercise('shuffle'),
      [routine('r1'), { id: 'r2', name: 'r2', items: [{ id: 'r2-1', exerciseId: 'paradiddle', tempo: 60 }] }],
    ],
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
      app.current.routines.save(routine('r3'))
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
      app.current.routines.save(routine('r3', 'own-1'))
      app.current.exercises.save(own('own-1', 'Own'))
    })
    await whenStored()
    expect(stored()).toEqual([routine('r1', 'shuffle'), routine('r2', 'shuffle', 'paradiddle'), routine('r3', 'own-1')])
    expect(storedOwn()).toEqual([own('own-1', 'Own')])
  })

  it('D11: drops no item that only this tab is missing the exercise of', async () => {
    store(routine('r1', 'own-1', 'shuffle'))
    // Another tab stores the exercise before this tab looks, and this tab has not heard of it.
    await unheard(() => storeOwn(own('own-1', 'Own')))
    const app = stores()
    await whenStored()
    expect(app.current.routines.routines).toEqual([routine('r1', 'own-1', 'shuffle')])
    expect(app.current.exercises.own).toEqual([own('own-1', 'Own')])
    expect(await inIndexedDBOf('routine')).toEqual([['r1', routine('r1', 'own-1', 'shuffle')]])
  })
})
