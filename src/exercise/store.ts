import { useCallback, useEffect, useState } from 'react'
import { defaultExercises } from './defaults'
import type { Exercise } from './model'

const KEY = 'stick-figures.exercises'

/** User exercises, kept in localStorage for now (moves to a DB later). */
export interface StoredExercise {
  exercise: Exercise
  /** Editor-specific source document, so the exercise can be re-opened in the editor that made it. */
  source?: { editor: string; doc: unknown }
}

function load(): StoredExercise[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as StoredExercise[]
  } catch {
    return []
  }
}

export function useExercises() {
  const [own, setOwn] = useState<StoredExercise[]>(load)

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(own))
  }, [own])

  // Keep several open views in sync.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => e.key === KEY && setOwn(load())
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
