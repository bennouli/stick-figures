import { useCallback, useEffect, useState } from 'react'
import { defaultExercises } from './defaults'
import type { Exercise } from './model'

export const EXERCISES_KEY = 'stick-figures.exercises'
const KEY = EXERCISES_KEY

/** User exercises, kept in localStorage for now (moves to a DB later). */
export interface StoredExercise {
  exercise: Exercise
  /** Editor-specific source document, so the exercise can be re-opened in the editor that made it. */
  source?: { editor: string; doc: unknown }
}

/** What is stored, or no exercises when that is not a list. */
function load(): StoredExercise[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(stored) ? (stored as StoredExercise[]) : []
  } catch {
    return []
  }
}

/**
 * The ids of every exercise there is at this moment: the built-in ones and those in storage. They are read
 * from storage and not from a tab's own list, which is behind while changes made in other tabs are on their way.
 */
export const exerciseIdsNow = () => new Set([...defaultExercises, ...load().map((o) => o.exercise)].map((e) => e.id))

export function useExercises() {
  const [own, setOwn] = useState<StoredExercise[]>(load)

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(own))
  }, [own])

  // Keep several open views in sync. A null key means another tab cleared all storage: a tab that kept its
  // exercises then would write them back later, after routines that point at them.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => (e.key === KEY || e.key === null) && setOwn(load())
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const save = useCallback((item: StoredExercise) => {
    setOwn((list) => {
      const i = list.findIndex((x) => x.exercise.id === item.exercise.id)
      return i === -1 ? [...list, item] : list.map((x, j) => (j === i ? item : x))
    })
  }, [])

  const remove = useCallback((id: string) => setOwn((list) => list.filter((x) => x.exercise.id !== id)), [])

  /** Any exercise by id, built-in or own. */
  const find = (id: string) => [...defaultExercises, ...own.map((o) => o.exercise)].find((e) => e.id === id)

  return { builtIn: defaultExercises, own, find, save, remove }
}

export type ExerciseStore = ReturnType<typeof useExercises>
