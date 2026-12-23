import { act } from '@testing-library/react'
import type { Exercise } from '../exercise/model'
import type { StoredExercise } from '../exercise/store'
import type { Routine, RoutineItem } from '../routines/model'

// Routines and the user's own exercises as the tests put them into the browser's storage and read them back.

export const ROUTINES = 'stick-figures.routines'
export const EXERCISES = 'stick-figures.exercises'

export const routine = (id: string, name: string, ...items: RoutineItem[]): Routine => ({ id, name, items })
/** Puts these routines into storage, in place of what is there. */
export const store = (...routines: Routine[]) => localStorage.setItem(ROUTINES, JSON.stringify(routines))
/** The routines as they are in storage now. */
export const stored = () => JSON.parse(localStorage.getItem(ROUTINES) ?? '[]') as Routine[]

/** One of the user's own exercises, as it is stored: no bars, in 4/4. */
export const own = (id: string, title: string, start = 80) => ({
  exercise: { id, title, tempo: { start }, timeSignature: { beats: 4, unit: 4 }, measures: [] } satisfies Exercise,
})
/** Puts these exercises into storage as the user's own, in place of what is there. */
export const storeOwn = (...items: StoredExercise[]) => localStorage.setItem(EXERCISES, JSON.stringify(items))
/** The user's own exercises as they are in storage now. */
export const storedOwn = () => JSON.parse(localStorage.getItem(EXERCISES) ?? '[]') as StoredExercise[]

/** Warm-up with two built-in exercises. */
export const warmUpOfTwo = () => routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }, { id: 'i2', exerciseId: 'rock-8ths', tempo: 80 })
/** Warm-up with three items: the paradiddle twice, at its own tempo each time, around a built-in exercise in 6/8. */
export const warmUpOfThree = () =>
  routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }, { id: 'i2', exerciseId: 'six-eight', tempo: 72 }, { id: 'i3', exerciseId: 'paradiddle', tempo: 104 })

/** Everything the app has stored. A test that says something stores nothing compares this before and after. */
export const everythingStored = () => ({ ...localStorage })

/** What another tab does: it changes what is stored, with the helpers above, and this tab hears of it. */
export const elsewhere = async (change: () => void) => {
  change()
  // No key: this tab looks at everything again.
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: null })))
}
