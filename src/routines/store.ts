import { useCallback, useEffect, useRef, useState } from 'react'
import { EXERCISES_KEY, exerciseIdsNow } from '../exercise/store'
import { type Routine, withoutMissingItems } from './model'

const KEY = 'stick-figures.routines'

/** What is stored, or no routines when that is not a list. */
function read(): Routine[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(stored) ? (stored as Routine[]) : []
  } catch {
    return []
  }
}

/**
 * The routines without the items whose exercise cannot be found. Such an item is dropped without a word:
 * nothing tells the user, and nothing is logged or sent.
 *
 * "Cannot be found" is asked of the storage as it is at this moment, never of this tab's list of exercises.
 * That list is behind while changes from other tabs are on their way, so a routine can reach this tab
 * before the exercise it points at does. In storage it cannot: an exercise is always written before any
 * item that refers to it. So an item that is in `routines` and whose exercise is not in storage has lost it.
 */
const present = (routines: Routine[]) => {
  const ids = exerciseIdsNow()
  return withoutMissingItems(routines, (id) => ids.has(id))
}

/** The stored routines, read before the exercises they are checked against. */
const load = () => present(read())

/**
 * The user's routines, kept in localStorage like their exercises. None ship with the app.
 * Use it once, in the app shell, after `useExercises`: a write here then follows the exercises' write,
 * so no other tab sees a routine before the exercises it points at.
 */
export function useRoutines() {
  const [routines, setRoutines] = useState<Routine[]>(load)
  // This tab has a change that the effect below has not written yet.
  const unwritten = useRef(false)

  // The list is checked once more before it is written: a Save can still carry an item whose exercise went
  // while the routine was being edited. This runs after the exercises' own write, so an exercise saved in
  // the same go is in storage by now. A list that loses an item is written on its next turn here.
  useEffect(() => {
    const kept = present(routines)
    if (kept === routines) {
      localStorage.setItem(KEY, JSON.stringify(routines))
      unwritten.current = false
    }
    // eslint-disable-next-line react/set-state-in-effect -- only the storage can tell, and only once the exercises are written
    else setRoutines(kept)
  }, [routines])

  // Keep several open tabs in sync. A change to the exercises is a reason to look as well: it may have
  // taken one that a routine here points at. The routines are then read again, not taken from this tab's
  // list, which may be behind the storage and would overwrite it. A null key means all storage was cleared.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => (e.key === KEY || e.key === EXERCISES_KEY || e.key === null) && setRoutines(load())
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  /**
   * Makes a change to the routines as they are stored at this moment, not as this tab last saw them: its
   * own list is behind while a change from another tab is on its way, and written back it would undo that
   * change. Only a further change made before the last one is written goes on from this tab's list, which
   * then is the stored one with that change. The writing itself stays with the effect above.
   */
  const change = useCallback((edit: (list: Routine[]) => Routine[]) => {
    const stored = unwritten.current ? undefined : load()
    unwritten.current = true
    setRoutines((list) => edit(stored ?? list))
  }, [])

  /**
   * Stores a new routine at the end, or replaces the one with its id. A stored routine keeps its Keep
   * running as it is stored now: the routine handed in may be older than the last toggle.
   */
  const save = useCallback(
    (routine: Routine) =>
      change((list) => (list.some((r) => r.id === routine.id) ? list.map((r) => (r.id === routine.id ? { ...routine, keepRunning: r.keepRunning } : r)) : [...list, routine])),
    [change],
  )

  /** Sets a stored routine's Keep running, at once and on its own: it is not part of what edit state saves. */
  const setKeepRunning = useCallback((id: string, keepRunning: boolean) => change((list) => list.map((r) => (r.id === id ? { ...r, keepRunning } : r))), [change])

  const remove = useCallback((id: string) => change((list) => list.filter((r) => r.id !== id)), [change])

  /** Takes the exercise out of every routine: each of its items goes, the routines stay. */
  const removeExercise = useCallback((exerciseId: string) => change((list) => withoutMissingItems(list, (id) => id !== exerciseId)), [change])

  const find = (id: string) => routines.find((r) => r.id === id)

  return { routines, find, save, setKeepRunning, remove, removeExercise }
}

export type RoutineStore = ReturnType<typeof useRoutines>
