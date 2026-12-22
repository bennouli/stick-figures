/**
 * Practice routine data model. Plain JSON-serializable objects, stored like exercises.
 * A routine points at its exercises by id, so an edit to an exercise shows in every routine that uses it.
 */

import { clampBpm } from '../audio/metronome'
import type { Exercise } from '../exercise/model'

/** An exercise's place in a routine. The same exercise can have several, each its own item. */
export interface RoutineItem {
  id: string
  exerciseId: string
  /** Item tempo in BPM: starts as the exercise's start tempo, then belongs to the item. */
  tempo: number
  note?: string
}

export interface Routine {
  id: string
  name: string
  /** In practice order. May be empty. */
  items: RoutineItem[]
  /** Whether a running click carries on when practice moves to another item. Absent means on. */
  keepRunning?: boolean
}

/**
 * An id for something new. Unique also among ids made in the same millisecond, and made without
 * `crypto.randomUUID`, which browsers only offer on https.
 */
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

export const newRoutineId = () => newId('routine')

/** What the dashed tile starts from. It is not stored until it is saved. */
export const newRoutine = (id = newRoutineId()): Routine => ({ id, name: 'New routine', items: [] })

/** The name to show: a routine saved without one is still listed. */
export const routineName = (routine: Routine) => routine.name.trim() || 'Untitled'

/** A new place for the exercise in a routine. Its item tempo starts as the exercise's start tempo. */
export const newItem = (exercise: Exercise): RoutineItem => ({ id: newId('item'), exerciseId: exercise.id, tempo: clampBpm(exercise.tempo.start) })

/** The routine with the exercise added as a new item at the end, also when it is in the routine already. */
export const addItem = (routine: Routine, exercise: Exercise): Routine => ({ ...routine, items: [...routine.items, newItem(exercise)] })

/** How many routine items there are, in the words shown to the user: "1 exercise", "3 exercises". */
export const itemCountText = (count: number) => (count === 1 ? '1 exercise' : `${count} exercises`)

/** Looks an exercise up by its id, among the built-in ones and the user's own. */
export type FindExercise = (id: string) => Exercise | undefined

/** A routine item together with the exercise it points at. */
export interface FoundItem {
  item: RoutineItem
  exercise: Exercise
}

/**
 * A routine's items in order, each with its exercise. An item whose exercise cannot be found is left
 * out, so the numbering runs over the items that are shown.
 */
export const foundItems = (routine: Routine, find: FindExercise): FoundItem[] =>
  routine.items.flatMap((item) => {
    const exercise = find(item.exerciseId)
    return exercise ? [{ item, exercise }] : []
  })

/** The routines that use the exercise: those with at least one item that points at it. */
export const routinesUsing = (routines: Routine[], exerciseId: string) => routines.filter((routine) => routine.items.some((item) => item.exerciseId === exerciseId))

// Edits to a routine's items. Each goes by the item's id, never by its place or its exercise: the same
// exercise can be in a routine more than once, and an item whose exercise is missing has no row.

const withItem = (routine: Routine, itemId: string, change: (item: RoutineItem) => RoutineItem): Routine => ({
  ...routine,
  items: routine.items.map((item) => (item.id === itemId ? change(item) : item)),
})

/** The routine without that item. Other items of the same exercise stay. */
export const removeItem = (routine: Routine, itemId: string): Routine => ({ ...routine, items: routine.items.filter((item) => item.id !== itemId) })

/** The routine with that item's tempo set, kept inside the metronome's range. The exercise is not touched. */
export const setItemTempo = (routine: Routine, itemId: string, tempo: number): Routine => withItem(routine, itemId, (item) => ({ ...item, tempo: clampBpm(tempo) }))

/** The routine with that item's note set. An emptied note is no note. */
export const setItemNote = (routine: Routine, itemId: string, note: string): Routine =>
  withItem(routine, itemId, ({ note: _before, ...item }) => (note ? { ...item, note } : item))

/**
 * The routine with one item moved to the place of another: dropped on a later item it lands after it,
 * on an earlier one before it. Unchanged when dropped on itself or when either is not in the routine.
 */
export const moveItem = (routine: Routine, itemId: string, ontoItemId: string): Routine => {
  const from = routine.items.findIndex((item) => item.id === itemId)
  const to = routine.items.findIndex((item) => item.id === ontoItemId)
  if (from === -1 || to === -1 || from === to) return routine
  const items = [...routine.items]
  items.splice(to, 0, ...items.splice(from, 1))
  return { ...routine, items }
}

/** Whether there is anything to practise: a routine with no item that can be shown cannot be practised. */
export const canPractise = (routine: Routine, find: FindExercise) => foundItems(routine, find).length > 0

/**
 * Every routine without the items whose exercise is not there, as `has` tells. Nothing else changes: no
 * routine goes, also not one left empty. A list that loses no item is given back as it is.
 */
export const withoutMissingItems = (routines: Routine[], has: (exerciseId: string) => boolean): Routine[] => {
  const missing = (item: RoutineItem) => !has(item.exerciseId)
  return routines.some((routine) => routine.items.some(missing))
    ? routines.map((routine) => (routine.items.some(missing) ? { ...routine, items: routine.items.filter((item) => !missing(item)) } : routine))
    : routines
}

/** Whether a running click carries on through a move. A routine that says nothing about it keeps it running. */
export const keepsRunning = (routine: Routine) => routine.keepRunning ?? true
