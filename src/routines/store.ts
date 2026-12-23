import { useCallback, useMemo } from 'react'
import { hasExercise } from '../exercise/store'
import type { RoutinePrefs, StoredRoutine } from '../store/content'
import { deviceStore } from '../store/deviceStore'
import { type Edited, saveEdited, savingEdited, UNOPENED } from '../store/editing'
import { contentAt, type Held, type Listed, listedOf, nameOf, removing, saving, setting, type Step, toEdit, together } from '../store/held'
import type { RecordKey } from '../store/record'
import { useRecords } from '../store/useRecords'
import type { Routine } from './model'

const keyOf = (id: string): RecordKey => ({ kind: 'routine', id })
/** Where a routine's Keep running is: in a record of its own, beside the routine (rule E6). */
const prefsKeyOf = (id: string): RecordKey => ({ kind: 'routine-prefs', id })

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

/** A routine as the Routines catalog has it: what its tile shows of it, and whether the tile carries the mark of a swap (see `Listed`). */
export interface ListedRoutine {
  routine: Routine
  swap?: Listed<'routine'>['swap']
}

/**
 * The user's routines as the Routines catalog has them, in the order of their ids and each with its Keep
 * running (rules W2 and W3). A record whose content names another id than its own is not listed.
 */
export const listedRoutines = (held: Held): ListedRoutine[] =>
  listedOf(held, 'routine').flatMap(({ id, content, swap }) => (content.id === id ? [{ routine: routineWith(content, contentAt(held, 'routine-prefs', id)), swap }] : []))

/**
 * The user's routines that are there, as the records show them: what a read view, an edit state and a
 * practice work from (rule W1). A swapped one with no account's version is not there: only the catalog
 * has it (rule W2).
 */
export const routinesOf = (held: Held): Routine[] => listedRoutines(held).flatMap(({ routine, swap }) => (swap === 'alone' ? [] : [routine]))

/**
 * The user saves a routine from its edit state: a new one is stored, one that is there is replaced.
 * `edited` is what the edit state remembers of the record and whether it has unsaved changes (rules Y12
 * and Y17).
 *
 * It is stored with the items whose exercise is there at that moment, as the records the step is made to
 * have it. This is the only place an item goes because its exercise is missing (rule E4): everywhere else
 * such an item is hidden and stays (rule E2). An exercise this version of the app cannot read is there.
 *
 * A Save from an edit state without unsaved changes stores nothing for a routine that is there, so it
 * drops no item either (rule Y17 before rule E4). A routine can reach a device before its exercises do:
 * a Save that changed nothing must not take their items out for good and send that to the account as an
 * edit. Hidden items are no unsaved change: edit state says what one is, as for its warning on leaving.
 *
 * Only the routine itself is stored, never its Keep running, which stays as it is: the routine handed in
 * may be older than the last toggle.
 */
export const savingRoutine =
  ({ id, name, items }: Routine, { opened, changed }: Edited, now: number): Step =>
  (held, unreadable) =>
    saving(keyOf(id), { id, name, items: items.filter((item) => hasExercise(held, item.exerciseId, unreadable)) }, opened, now, changed)(held, unreadable)

/**
 * The user toggles a routine's Keep running. It is stored at once and on its own, and never makes the
 * routine itself an unsent change. For a routine that is no longer there it does nothing (rule E6).
 */
export const settingKeepRunning =
  (id: string, keepRunning: boolean, now: number): Step =>
  (held, unreadable) =>
    contentAt(held, 'routine', id) ? setting(prefsKeyOf(id), { keepRunning }, now)(held, unreadable) : []

/**
 * The user deletes a routine. Its Keep running goes with it (rule E6). A routine whose record this version of
 * the app cannot read stays (rule D10), and so does its Keep running.
 */
export const removingRoutine =
  (id: string, now: number): Step =>
  (held, unreadable) =>
    unreadable.has(nameOf(keyOf(id))) ? [] : together(removing(keyOf(id), now), removing(prefsKeyOf(id), now))(held, unreadable)

/**
 * The user's routines, kept in the device store like their exercises. None ship with the app.
 *
 * A routine is handed out with every item it is stored with, also those whose exercise is not there: what
 * shows a routine leaves them out (`foundItems`), and only a `save` that stores drops them.
 */
export function useRoutines() {
  const records = useRecords()
  /** The routines as the Routines catalog has them: each entry says whether its tile carries the mark (rules W2 and W3). */
  const listed = useMemo(() => listedRoutines(records), [records])
  const routines = useMemo(() => routinesOf(records), [records])

  /**
   * Stores a routine from its edit state, without the items whose exercise is not there at that moment
   * (rule E4). `edited` is what the edit state says with the save: without unsaved changes nothing is
   * stored and no item goes (rule Y17). See `savingRoutine`. If the routine cannot be read any more, it is
   * stored as a new one (rule D10: `savingEdited`).
   */
  const save = useCallback((routine: Routine, edited: Edited = UNOPENED) => {
    const key = keyOf(routine.id)
    const now = Date.now()
    return saveEdited(key, edited.opened, savingEdited(key, edited, (id, opened) => savingRoutine({ ...routine, id }, { ...edited, opened }, now)))
  }, [])

  /** Sets a stored routine's Keep running, at once and on its own: it is not part of what edit state saves. */
  const setKeepRunning = useCallback((id: string, keepRunning: boolean) => deviceStore().change(settingKeepRunning(id, keepRunning, Date.now())), [])

  const remove = useCallback((id: string) => deviceStore().change(removingRoutine(id, Date.now())), [])

  const find = (id: string) => routines.find((r) => r.id === id)

  /** The routine whose edit state may open under this id, if there is one: see `toEdit`. */
  const findToEdit = (id: string) => toEdit(records, keyOf(id), find(id))

  return { routines, listed, find, findToEdit, save, setKeepRunning, remove }
}

export type RoutineStore = ReturnType<typeof useRoutines>
