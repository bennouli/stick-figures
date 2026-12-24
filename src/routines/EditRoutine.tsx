import { useId, useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import type { ExerciseStore } from '../exercise/store'
import { passing, useConfirmLeave } from '../lib/useConfirmLeave'
import { type OnTopOf, useMaySave } from '../store/editing'
import { ExercisePicker } from './ExercisePicker'
import { ItemList } from './ItemList'
import { addItem, foundItems, itemCountText, type Routine, routineName } from './model'
import { SHEET_WIDTH } from './sheetLayout'
import { SheetViewer } from './SheetViewer'
import { SidebarLayout, SidebarToggle } from './Sidebar'

interface Props {
  /** What edit state opens with: the routine as it is stored, or a new one that is not stored yet. */
  initial: Routine
  /**
   * What edit state holds is unsaved changes on top of this, and not on top of `initial`: the routine was
   * opened with, or has got, a version that was set aside (rules W12 and W13).
   */
  onTopOf?: OnTopOf<Routine>
  /** Where the routine's exercises are looked up and picked from. */
  exerciseStore: ExerciseStore
  /** The routine was never saved. */
  isNew: boolean
  /** Stores the routine and leaves. */
  /** Save was pressed. `changed` is whether edit state has unsaved changes, the same as for its warning on leaving (rule Y17). */
  onSave: (routine: Routine, changed: boolean) => void
  /** Removes the routine and leaves. */
  onDelete: () => void
  /** Leaves without saving. With unsaved changes the leave waits for the answer to the Discard question. */
  onCancel: () => void
}

/**
 * The least width the paper keeps beside the list: the routine sheet at 60 %. With less, the list floats
 * over the paper, which then has the whole width to fit the sheet to.
 */
const PAPER_MIN_WIDTH = SHEET_WIDTH * 0.6
/** The width of the sidebar with the list of items: room for a row's picture, title, tempo and remove button. */
const LIST_WIDTH = 448

/** What edit state changes, as a string to compare by. Keep running is saved on its own and never makes a routine dirty. */
const editedKey = (routine: Routine) => JSON.stringify([routine.name, routine.items])

/**
 * A routine's edit state: entered with Edit or the dashed tile, left with Save or Cancel.
 * It works on its own copy, so nothing is stored before Save.
 */
export function EditRoutine({ initial, onTopOf = { saved: initial }, exerciseStore, isNew, onSave, onDelete, onCancel }: Props) {
  const [draft, setDraft] = useState(initial)
  const changed = onTopOf.saved === null || editedKey(draft) !== editedKey(onTopOf.saved)
  const leaving = useConfirmLeave(changed)
  const maySave = useMaySave()
  const nameId = useId()
  // Open on every entry into edit state, and kept only as long as this edit state lasts.
  const [listOpen, setListOpen] = useState(true)
  const listId = useId()
  // The items that have a row. One whose exercise is not there has none. It is left in the copy: it is
  // back if its exercise is while the routine is being edited, and a Save of a change drops it if not
  // (rule E4). On its own it is no unsaved change, and a Save without one stores nothing (rule Y17).
  const items = foundItems(draft, exerciseStore.find)

  return (
    <div className="flex h-full flex-col gap-4 page-pad">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Field className="min-w-40 flex-1">
          <FieldLabel htmlFor={nameId} className="sr-only">
            Routine name
          </FieldLabel>
          <Input id={nameId} value={draft.name} placeholder="Routine name" autoComplete="off" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </Field>
        <SidebarToggle open={listOpen} onOpenChange={setListOpen} controls={listId} />
        <AlertDialog>
          <AlertDialogTrigger render={<Button variant="destructive" />}>Delete routine</AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete "{routineName(draft)}"?</AlertDialogTitle>
              <AlertDialogDescription>
                {items.length === 0 ? 'The routine goes.' : `The routine and its ${itemCountText(items.length)} go.`} The exercises themselves stay.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => passing(onDelete)}>
                Delete routine
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={!maySave} onClick={() => passing(() => onSave(draft, changed))}>
          Save
        </Button>
      </div>

      {/* Cancel, a tab and the browser's back button all end here when there are unsaved changes. */}
      <AlertDialog open={leaving.asking} onOpenChange={(open) => !open && leaving.stay()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
            <AlertDialogDescription>
              {isNew ? 'The new routine is not kept.' : 'The routine goes back to how it was before you tapped Edit.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={leaving.leave}>
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SidebarLayout
        open={listOpen}
        id={listId}
        label="Exercise list"
        width={LIST_WIDTH}
        mainMinWidth={PAPER_MIN_WIDTH}
        sidebar={
          <>
            <ItemList items={items} onEdit={setDraft} />
            <ExercisePicker routine={draft} builtIn={exerciseStore.builtIn} own={exerciseStore.ownThere.map((o) => o.exercise)} onAdd={(exercise) => setDraft((d) => addItem(d, exercise))} />
          </>
        }
      >
        {/* A live preview of the routine sheet, as the read view shows it. */}
        <SheetViewer routine={draft} find={exerciseStore.find} />
      </SidebarLayout>
    </div>
  )
}
