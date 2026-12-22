import { useCallback, useEffect, useState } from 'react'
import type { Routine } from './model'

const KEY = 'stick-figures.routines'

function load(): Routine[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Routine[]
  } catch {
    return []
  }
}

/**
 * The user's routines, kept in localStorage like their exercises. None ship with the app.
 * Use it once, in the app shell, after `useExercises`: a write here then follows the exercises' write,
 * so no other tab sees a routine before the exercises it points at.
 */
export function useRoutines() {
  const [routines, setRoutines] = useState<Routine[]>(load)

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(routines))
  }, [routines])

  // Keep several open tabs in sync.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => e.key === KEY && setRoutines(load())
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  /** Stores a new routine at the end, or replaces the one with its id. */
  const save = useCallback((routine: Routine) => {
    setRoutines((list) => (list.some((r) => r.id === routine.id) ? list.map((r) => (r.id === routine.id ? routine : r)) : [...list, routine]))
  }, [])

  const remove = useCallback((id: string) => setRoutines((list) => list.filter((r) => r.id !== id)), [])

  const find = (id: string) => routines.find((r) => r.id === id)

  return { routines, find, save, remove }
}

export type RoutineStore = ReturnType<typeof useRoutines>
