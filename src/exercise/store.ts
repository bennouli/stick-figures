import { useCallback, useMemo } from 'react'
import { parseContent, type StoredExercise, type StoredRoutine } from '../store/content'
import { deviceStore } from '../store/deviceStore'
import { type Edited, saveEdited, savingEdited, UNOPENED } from '../store/editing'
import { contentsOf, hasUnreadableSwap, type Held, heldAt, type Listed, listedOf, nameOf, removing, saving, type Step, takesNoSave, toEdit } from '../store/held'
import { type RecordKey, shown } from '../store/record'
import { useRecords, useUnreadable } from '../store/useRecords'
import { fieldsOf, isId } from '../sync/protocol'
import { defaultExercises } from './defaults'

export type { StoredExercise }

const keyOf = (id: string): RecordKey => ({ kind: 'exercise', id })

/** An exercise as it is stored under another id: it names its id itself, and so does the document it was written as. */
export const withId = (id: string, { exercise, source }: StoredExercise): StoredExercise => ({
  exercise: { ...exercise, id },
  ...(source && { source: { ...source, doc: { ...fieldsOf(source.doc), id } } }),
})

/**
 * One of the user's own exercises as the Exercises list has it: what the list shows of it, and whether its
 * entry carries the mark of a swap (see `Listed`).
 */
export type ListedExercise = Listed<'exercise'>

/**
 * The user's own exercises as the Exercises list has them, in the order of their ids (rules W2 and W3). A
 * record whose content names another id than its own is not listed.
 */
export const listedExercises = (held: Held): ListedExercise[] => listedOf(held, 'exercise').filter(({ id, content }) => content.exercise.id === id)

/**
 * The user's own exercises that are there, in the order of their ids: what the exercise picker offers and
 * what a routine's items are looked up in (rule W1). A swapped one with no account's version is not there:
 * only the Exercises list has it (rule W2).
 */
export const ownExercises = (held: Held): StoredExercise[] => listedExercises(held).flatMap(({ content, swap }) => (swap === 'alone' ? [] : [content]))

const shipsWithTheApp = (id: string) => defaultExercises.some((exercise) => exercise.id === id)

/** Whether something is stored under this id that this version of the app cannot read: the record as a whole (`unreadable` names it), or one of a swapped record's two versions. */
const isUnreadable = (held: Held, id: string, unreadable: ReadonlySet<string>) => unreadable.has(nameOf(keyOf(id))) || hasUnreadableSwap(held, keyOf(id))

/**
 * Whether there is an exercise with this id as the records are: one that ships with the app, or one of
 * the user's own that is stored and not deleted. One that this version of the app cannot read is there too.
 */
export function hasExercise(held: Held, id: string, unreadable: ReadonlySet<string>) {
  const record = heldAt(held, keyOf(id))
  return shipsWithTheApp(id) || isUnreadable(held, id, unreadable) || (record !== undefined && shown(record) !== null)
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
 * Whether an id can be a new exercise's, by its form. The account has to take it, or the exercise could never
 * be sent. And it has to stand in an address as it is: what an address writes in another way, as a slash or a
 * space, no id needs, and every link to the exercise would have to get right.
 */
const isIdForNew = (id: string) => isId(id) && encodeURIComponent(id) === id

/**
 * Whether a new exercise may be made under this id, as the records are (rule E11). Whatever makes a new
 * exercise under an id it was handed, as the editor does for its address, asks here first.
 *
 * It may not when the id belongs to something else, because saving the new exercise would take that over:
 * - an exercise whose delete is waiting to be sent, or any other record of an exercise that is held under
 *   the id, also one whose content this version of the app cannot read;
 * - what is stored under the id and is no record this version of the app can read: `unreadable` names it.
 *   A save under its id would not be stored (rule D10);
 * - an exercise that is not there while an item of a stored routine names it, in what the routine shows
 *   or in what a swapped routine has set aside: the item is hidden, and is shown again with whatever
 *   exercise gets the id (rule E5);
 * - an exercise that ships with the app.
 *
 * Nor may it when the id has not the form of one (`isIdForNew`). An exercise that is stored under such an id
 * is not asked about here: it opens like any other.
 *
 * A swapped exercise is not asked about here: its address asks the question of rule W4, so for it the
 * answer is yes. It is no when this version of the app cannot read one of the two versions: then there is
 * no question, and saving the new exercise would end the swap and take the place of both.
 */
export function mayMakeExercise(held: Held, id: string, unreadable: ReadonlySet<string>) {
  const record = heldAt(held, keyOf(id))
  if (isUnreadable(held, id, unreadable)) return false
  return record ? record.state === 'swapped' : isIdForNew(id) && !shipsWithTheApp(id) && !namedByRoutineItem(held, id)
}

/** The user saves an exercise: a new one, or the one with its id. `edited` is what the editor that saves it says with it. */
export function savingExercise(item: StoredExercise, edited: Edited, now: number): Step {
  const key = keyOf(item.exercise.id)
  return savingEdited(key, edited, (id, opened) => saving(keyOf(id), withId(id, item), opened, now, edited.changed))
}

/** The exercises: those that ship with the app, and the user's own, which are kept in the device store. */
export function useExercises() {
  const records = useRecords()
  const unreadable = useUnreadable()
  /** The user's own exercises as the Exercises list has them: each entry says whether it carries the mark (rules W2 and W3). */
  const own = useMemo(() => listedExercises(records), [records])
  /** The user's own exercises that are there: the ones a picker offers and `find` finds (see `ownExercises`). */
  const ownThere = useMemo(() => ownExercises(records), [records])

  /**
   * Stores what is saved as an exercise: a new one, or the one with its id. `edited` is what the editor
   * that saves it remembers of the record and whether it has unsaved changes (rules Y12 and Y17), and the id
   * it is stored under if the record does not take it (`savingEdited`); a save that comes from no editor of
   * that exercise, as a copy does, says nothing. Gives what the editor remembers of the record from now on.
   */
  const save = useCallback((item: StoredExercise, edited: Edited = UNOPENED) => saveEdited(keyOf(item.exercise.id), edited.opened, savingExercise(item, edited, Date.now())), [])

  const remove = useCallback((id: string) => deviceStore().change(removing(keyOf(id), Date.now())), [])

  /** Any exercise that is there, by id: built-in or own. */
  const find = (id: string) => [...defaultExercises, ...ownThere.map((o) => o.exercise)].find((e) => e.id === id)

  /** The exercise that the editor may open under this id, if there is one: see `toEdit`. */
  const findToEdit = (id: string) => toEdit(records, keyOf(id), find(id))

  /** Whether a new exercise may be made under this id: see `mayMakeExercise`. */
  const mayMake = (id: string) => mayMakeExercise(records, id, unreadable)

  /** Whether an open editor's save of this exercise makes a new one: see `takesNoSave`. */
  const savesAsNew = (id: string) => takesNoSave(records, keyOf(id), unreadable)

  return { builtIn: defaultExercises, own, ownThere, find, findToEdit, mayMake, savesAsNew, save, remove }
}

export type ExerciseStore = ReturnType<typeof useExercises>
