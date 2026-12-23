import { useCallback, useMemo } from 'react'
import type { StoredExercise } from '../store/content'
import { deviceStore } from '../store/deviceStore'
import { contentsOf, type Held, heldAt, removing, setting } from '../store/held'
import { type RecordKey, shown } from '../store/record'
import { useRecords } from '../store/useRecords'
import { defaultExercises } from './defaults'

export type { StoredExercise }

const keyOf = (id: string): RecordKey => ({ kind: 'exercise', id })

/** The user's own exercises as the records show them, in the order of their ids. A record whose content names another id than its own is not shown. */
export const ownExercises = (held: Held): StoredExercise[] => contentsOf(held, 'exercise').flatMap(({ id, content }) => (content.exercise.id === id ? [content] : []))

/**
 * Whether there is an exercise with this id as the records are: one that ships with the app, or one of
 * the user's own that is stored and not deleted. One that this version of the app cannot read is there too.
 */
export function hasExercise(held: Held, id: string) {
  const record = heldAt(held, keyOf(id))
  return defaultExercises.some((exercise) => exercise.id === id) || (record !== undefined && shown(record) !== null)
}

/** The exercises: those that ship with the app, and the user's own, which are kept in the device store. */
export function useExercises() {
  const records = useRecords()
  const own = useMemo(() => ownExercises(records), [records])

  /** Stores a new exercise, or replaces the one with its id. */
  const save = useCallback((item: StoredExercise) => {
    deviceStore().change(setting(keyOf(item.exercise.id), item, Date.now()))
    deviceStore().saved()
  }, [])

  const remove = useCallback((id: string) => deviceStore().change(removing(keyOf(id), Date.now())), [])

  /** Any exercise by id, built-in or own. */
  const find = (id: string) => [...defaultExercises, ...own.map((o) => o.exercise)].find((e) => e.id === id)

  return { builtIn: defaultExercises, own, find, save, remove }
}

export type ExerciseStore = ReturnType<typeof useExercises>
