import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Exercise } from '../exercise/model'
import { useExercises } from '../exercise/store'
import type { Routine } from './model'
import { useRoutines } from './store'

const ROUTINES = 'stick-figures.routines'
const EXERCISES = 'stick-figures.exercises'
const own = (id: string) => ({
  exercise: { id, title: id, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } satisfies Exercise,
})
const routine = (id: string, ...exerciseIds: string[]): Routine => ({
  id,
  name: id,
  items: exerciseIds.map((exerciseId, i) => ({ id: `${id}-${i}`, exerciseId, tempo: 60 })),
})
const stored = () => JSON.parse(localStorage.getItem(ROUTINES) ?? 'null') as Routine[]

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
      app.current.exercises.save(own('own-1'))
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
