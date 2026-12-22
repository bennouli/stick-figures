/**
 * Practice routine data model. Plain JSON-serializable objects, stored like exercises.
 * A routine points at its exercises by id, so an edit to an exercise shows in every routine that uses it.
 */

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

export const exerciseCount = (routine: Routine) => (routine.items.length === 1 ? '1 exercise' : `${routine.items.length} exercises`)
