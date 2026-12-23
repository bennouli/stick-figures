import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useExercises } from '../../exercise/store'
import { EXERCISES, own, ROUTINES, routine as named, stored } from '../../test/routines'
import type { Routine } from '../model'
import { type RoutineStore, useRoutines } from '../store'

// What the stores do with a routine depends on its id and on the exercises its items point at, so that is
// all a routine is given here: its name is its id, and each item is numbered and has the same tempo.
const routine = (id: string, ...exerciseIds: string[]): Routine =>
  named(id, id, ...exerciseIds.map((exerciseId, i) => ({ id: `${id}-${i}`, exerciseId, tempo: 60 })))

/** Both stores in one component, in the order the app shell calls them. */
const stores = () => renderHook(() => ({ exercises: useExercises(), routines: useRoutines() })).result

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('the exercises and the routines, stored under their own keys', () => {
  it('are written exercises first, so no other tab finds a routine before the exercises it points at', () => {
    const written = vi.spyOn(Storage.prototype, 'setItem')
    stores()
    expect(written.mock.calls.map(([key]) => key)).toEqual([EXERCISES, ROUTINES])
  })

  it('keep an item that is saved in the same go as its exercise: the exercise is in storage before the item is looked at', () => {
    const app = stores()
    const written = vi.spyOn(Storage.prototype, 'setItem')
    act(() => {
      app.current.routines.save(routine('r1', 'own-1', 'shuffle'))
      app.current.exercises.save(own('own-1', 'Own'))
    })
    expect(written.mock.calls.map(([key]) => key)).toEqual([EXERCISES, ROUTINES])
    expect(app.current.routines.routines).toEqual([routine('r1', 'own-1', 'shuffle')])
    expect(stored()).toEqual([routine('r1', 'own-1', 'shuffle')])
  })

  it('read stored exercises that are no list as no exercises', () => {
    localStorage.setItem(EXERCISES, '{"not":"a list"}')
    localStorage.setItem(ROUTINES, JSON.stringify([routine('r1', 'own-1', 'shuffle')]))
    const app = stores()
    expect(app.current.exercises.own).toEqual([])
    expect(app.current.routines.routines).toEqual([{ id: 'r1', name: 'r1', items: [{ id: 'r1-1', exerciseId: 'shuffle', tempo: 60 }] }])
  })
})

describe('a change to the routines, made while another tab has stored routines that this tab has not heard of yet', () => {
  /** This tab starts with one routine; another tab then stores a second one, and no `storage` event has arrived. */
  const behindAnotherTab = () => {
    localStorage.setItem(ROUTINES, JSON.stringify([routine('r1', 'shuffle')]))
    const app = stores()
    localStorage.setItem(ROUTINES, JSON.stringify([routine('r1', 'shuffle'), routine('r2', 'shuffle', 'paradiddle')]))
    return app
  }

  it('keeps the routine the other tab saved when Keep running is toggled here', () => {
    const app = behindAnotherTab()
    act(() => app.current.routines.setKeepRunning('r1', false))
    const both = [{ ...routine('r1', 'shuffle'), keepRunning: false }, routine('r2', 'shuffle', 'paradiddle')]
    expect(stored()).toEqual(both)
    expect(app.current.routines.routines).toEqual(both)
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
  ])('is made to what is stored at that moment: %s', (_, change, after) => {
    const app = behindAnotherTab()
    act(() => change(app.current.routines))
    expect(stored()).toEqual(after)
    expect(app.current.routines.routines).toEqual(after)
  })

  it('keeps every change of several made in one go', () => {
    const app = behindAnotherTab()
    act(() => {
      app.current.routines.save(routine('r3'))
      app.current.routines.setKeepRunning('r1', false)
      app.current.routines.setKeepRunning('r2', false)
    })
    expect(stored()).toEqual([{ ...routine('r1', 'shuffle'), keepRunning: false }, { ...routine('r2', 'shuffle', 'paradiddle'), keepRunning: false }, routine('r3')])
  })

  it('still writes the routines once, after the exercises', () => {
    const app = behindAnotherTab()
    const written = vi.spyOn(Storage.prototype, 'setItem')
    act(() => {
      app.current.routines.save(routine('r3', 'own-1'))
      app.current.exercises.save(own('own-1', 'Own'))
    })
    expect(written.mock.calls.map(([key]) => key)).toEqual([EXERCISES, ROUTINES])
    expect(stored()).toEqual([routine('r1', 'shuffle'), routine('r2', 'shuffle', 'paradiddle'), routine('r3', 'own-1')])
  })
})
