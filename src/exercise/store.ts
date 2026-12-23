import { useCallback, useMemo } from 'react'
import { parseContent, type StoredExercise, type StoredRoutine } from '../store/content'
import { deviceStore } from '../store/deviceStore'
import { type Edited, saveEdited, UNOPENED } from '../store/editing'
import { contentsOf, type Held, heldAt, removing, saving } from '../store/held'
import { type RecordKey, shown } from '../store/record'
import { useRecords } from '../store/useRecords'
import { defaultExercises } from './defaults'

export type { StoredExercise }

const keyOf = (id: string): RecordKey => ({ kind: 'exercise', id })

/** The user's own exercises as the records show them, in the order of their ids. A record whose content names another id than its own is not shown. */
export const ownExercises = (held: Held): StoredExercise[] => contentsOf(held, 'exercise').flatMap(({ id, content }) => (content.exercise.id === id ? [content] : []))

const shipsWithTheApp = (id: string) => defaultExercises.some((exercise) => exercise.id === id)

/**
 * Whether there is an exercise with this id as the records are: one that ships with the app, or one of
 * the user's own that is stored and not deleted. One that this version of the app cannot read is there too.
 */
export function hasExercise(held: Held, id: string) {
  const record = heldAt(held, keyOf(id))
  return shipsWithTheApp(id) || (record !== undefined && shown(record) !== null)
}

/** What the swapped routines have set aside, as far as this version of the app can read it. A routine's set-aside version becomes the routine again if the user saves it. */
const routinesSetAside = (held: Held): StoredRoutine[] =>
  [...held.values()].flatMap((record) => {
    const setAside = record.kind === 'routine' && record.state === 'swapped' ? parseContent.routine(record.swap.doc) : undefined
    return setAside?.ok ? [setAside.value] : []
  })

/**
 * Whether an item of a stored routine names the exercise, whether or not the exercise is there. The items
 * of a routine are those it shows and, for a swapped routine, also those of the version it has set aside:
 * they are shown again if the user saves that version.
 */
const namedByRoutineItem = (held: Held, id: string) =>
  [...contentsOf(held, 'routine').map(({ content }) => content), ...routinesSetAside(held)].some((routine) => routine.items.some((item) => item.exerciseId === id))

/**
 * Whether a new exercise may be made under this id, as the records are (rule E11). Whatever makes a new
 * exercise under an id it was handed, as the editor does for its address, asks here first.
 *
 * It may not when the id belongs to something else, because saving the new exercise would take that over:
 * - an exercise whose delete is waiting to be sent, or any other record of an exercise that is held under
 *   the id, also one this version of the app cannot read;
 * - an exercise that is not there while an item of a stored routine names it, in what the routine shows
 *   or in what a swapped routine has set aside: the item is hidden, and is shown again with whatever
 *   exercise gets the id (rule E5);
 * - an exercise that ships with the app.
 *
 * A swapped exercise is not asked about here: its address asks the question of rule W4, so for it the
 * answer is yes.
 */
export function mayMakeExercise(held: Held, id: string) {
  const record = heldAt(held, keyOf(id))
  if (record?.state === 'swapped') return true
  return !record && !shipsWithTheApp(id) && !namedByRoutineItem(held, id)
}

/** The exercises: those that ship with the app, and the user's own, which are kept in the device store. */
export function useExercises() {
  const records = useRecords()
  const own = useMemo(() => ownExercises(records), [records])

  /**
   * Stores what is saved as an exercise: a new one, or the one with its id. `edited` is what the editor
   * that saves it remembers of the record and whether it has unsaved changes (rules Y12 and Y17); a save
   * that comes from no editor of that exercise, as a copy does, says nothing. Gives what the editor
   * remembers of the record from now on.
   */
  const save = useCallback((item: StoredExercise, { opened, changed }: Edited = UNOPENED) => saveEdited(keyOf(item.exercise.id), opened, saving(keyOf(item.exercise.id), item, opened, Date.now(), changed)), [])

  const remove = useCallback((id: string) => deviceStore().change(removing(keyOf(id), Date.now())), [])

  /** Any exercise by id, built-in or own. */
  const find = (id: string) => [...defaultExercises, ...own.map((o) => o.exercise)].find((e) => e.id === id)

  /** Whether a new exercise may be made under this id: see `mayMakeExercise`. */
  const mayMake = (id: string) => mayMakeExercise(records, id)

  return { builtIn: defaultExercises, own, find, mayMake, save, remove }
}

export type ExerciseStore = ReturnType<typeof useExercises>
