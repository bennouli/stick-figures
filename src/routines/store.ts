import { useCallback, useEffect, useMemo } from 'react'
import { hasExercise } from '../exercise/store'
import type { RoutinePrefs, StoredRoutine } from '../store/content'
import { deviceStore } from '../store/deviceStore'
import { contentAt, contentsOf, type Held, removing, setting, type Step, together } from '../store/held'
import type { RecordKey } from '../store/record'
import { useRecords } from '../store/useRecords'
import { type Routine, withoutMissingItems } from './model'

const keyOf = (id: string): RecordKey => ({ kind: 'routine', id })
/** Where a routine's Keep running is: in a record of its own, beside the routine (rule E6). */
const prefsKeyOf = (id: string): RecordKey => ({ kind: 'routine-prefs', id })

/** The stored routines as the records show them, in the order of their ids. A record whose content names another id than its own is not shown. */
const storedRoutines = (held: Held): StoredRoutine[] => contentsOf(held, 'routine').flatMap(({ id, content }) => (content.id === id ? [content] : []))

const withPrefs = new WeakMap<StoredRoutine, Routine>()

/**
 * A routine as the app hands it around: what is stored for it, with its Keep running when there is a
 * record of that. No record means on, which a routine says by saying nothing. It is the same object for
 * as long as neither of the two changes.
 */
function routineWith(routine: StoredRoutine, prefs: RoutinePrefs | undefined): Routine {
  if (!prefs) return routine
  const made = withPrefs.get(routine)
  if (made?.keepRunning === prefs.keepRunning) return made
  const next = { ...routine, keepRunning: prefs.keepRunning }
  withPrefs.set(routine, next)
  return next
}

/** The user's routines as the records show them, each with its Keep running. */
export const routinesOf = (held: Held): Routine[] => storedRoutines(held).map((routine) => routineWith(routine, contentAt(held, 'routine-prefs', routine.id)))

/**
 * The user saves a routine: a new one is stored, one that is there is replaced. Only the routine itself is
 * stored, never its Keep running, which stays as it is: the routine handed in may be older than the last
 * toggle.
 */
export const savingRoutine = ({ id, name, items }: Routine, now: number): Step => setting(keyOf(id), { id, name, items }, now)

/**
 * The user toggles a routine's Keep running. It is stored at once and on its own, and never makes the
 * routine itself an unsent change. For a routine that is no longer there it does nothing (rule E6).
 */
export const settingKeepRunning =
  (id: string, keepRunning: boolean, now: number): Step =>
  (held) =>
    contentAt(held, 'routine', id) ? setting(prefsKeyOf(id), { keepRunning }, now)(held) : []

/** The user deletes a routine. Its Keep running goes with it (rule E6). */
export const removingRoutine = (id: string, now: number): Step => together(removing(keyOf(id), now), removing(prefsKeyOf(id), now))

/**
 * Every stored routine loses the items whose exercise is not there, as `has` tells of the records the
 * step is made to. Nothing else changes: no routine goes, also not one left empty. Such an item is dropped
 * without a word: nothing tells the user, and nothing is logged or sent.
 */
const withoutItems =
  (has: (held: Held) => (exerciseId: string) => boolean, now: number): Step =>
  (held) => {
    const stored = storedRoutines(held)
    return withoutMissingItems(stored, has(held)).flatMap((routine, i) => (routine === stored[i] ? [] : setting(keyOf(routine.id), routine, now)(held)))
  }

/** Takes the exercise out of every routine: each of its items goes, the routines stay. */
export const removingExercise = (exerciseId: string, now: number): Step => withoutItems(() => (id) => id !== exerciseId, now)

/** Drops every item whose exercise cannot be found. */
export const droppingMissingItems = (now: number): Step => withoutItems((held) => (id) => hasExercise(held, id), now)

/**
 * The user's routines, kept in the device store like their exercises. None ship with the app.
 * Use it once, in the app shell: it is what drops the items whose exercise is gone.
 */
export function useRoutines() {
  const records = useRecords()
  const routines = useMemo(() => routinesOf(records), [records])

  // An item whose exercise cannot be found is dropped from its stored routine: when the app starts, after
  // a Save that still carried one, and whenever the records change, in this tab or in another. It is
  // looked for after the change is shown, so an exercise saved in the same go as its item is there by then.
  // What is dropped is decided once more where it is written, on the records as IndexedDB holds them (rule
  // D11): a tab that is behind drops nothing that only it is missing.
  useEffect(() => {
    const dropping = droppingMissingItems(Date.now())
    if (dropping(records).length > 0) deviceStore().change(dropping)
  }, [records])

  const save = useCallback((routine: Routine) => {
    deviceStore().change(savingRoutine(routine, Date.now()))
    deviceStore().saved()
  }, [])

  /** Sets a stored routine's Keep running, at once and on its own: it is not part of what edit state saves. */
  const setKeepRunning = useCallback((id: string, keepRunning: boolean) => deviceStore().change(settingKeepRunning(id, keepRunning, Date.now())), [])

  const remove = useCallback((id: string) => deviceStore().change(removingRoutine(id, Date.now())), [])

  const removeExercise = useCallback((exerciseId: string) => deviceStore().change(removingExercise(exerciseId, Date.now())), [])

  const find = (id: string) => routines.find((r) => r.id === id)

  return { routines, find, save, setKeepRunning, remove, removeExercise }
}

export type RoutineStore = ReturnType<typeof useRoutines>
