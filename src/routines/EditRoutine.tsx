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
import { useConfirmLeave } from '@/lib/useConfirmLeave'
import type { ExerciseStore } from '../exercise/store'
import { ExercisePicker } from './ExercisePicker'
import { ItemList } from './ItemList'
import { addItem, exerciseCount, foundItems, type Routine, routineName } from './model'
import { RoutineSheet, SHEET_WIDTH } from './RoutineSheet'
import { SidebarLayout, SidebarToggle } from './Sidebar'

interface Props {
  /** The routine as it is stored, or a new one that is not stored yet. */
  initial: Routine
  /** Where the routine's exercises are looked up and picked from. */
  exercises: ExerciseStore
  /** The routine was never saved. */
  isNew: boolean
  /** Stores the routine and leaves. */
  onSave: (routine: Routine) => void
  /** Removes the routine and leaves. */
  onDelete: () => void
  /** Leaves without saving. With unsaved changes the leave waits for the answer to the Discard question. */
  onCancel: () => void
}

/** How much smaller than full size the preview draws the routine sheet. */
const PREVIEW_ZOOM = 0.6
/** The width of the sidebar with the list of items: room for a row's picture, title, tempo and remove button. */
const LIST_WIDTH = 448

/** What edit state changes. Keep running is saved on its own and never makes a routine dirty. */
const edited = (routine: Routine) => JSON.stringify([routine.name, routine.items])

/**
 * A routine's edit state: entered with Edit or the dashed tile, left with Save or Cancel.
 * It works on its own copy, so nothing is stored before Save.
 */
export function EditRoutine({ initial, exercises, isNew, onSave, onDelete, onCancel }: Props) {
  const [draft, setDraft] = useState(initial)
  const leaving = useConfirmLeave(edited(draft) !== edited(initial))
  const nameId = useId()
  // Open on every entry into edit state, and kept only as long as this edit state lasts.
  const [listOpen, setListOpen] = useState(true)
  const listId = useId()
  // The items that have a row. One whose exercise went while the routine is being edited has none; it is
  // left in the copy, since only the storage can tell that it is lost, and is not stored again on Save.
  const items = foundItems(draft, exercises.find)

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
                {items.length === 0 ? 'The routine goes.' : `The routine and its ${exerciseCount({ ...draft, items: items.map((found) => found.item) })} go.`} The exercises themselves stay.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => leaving.pass(onDelete)}>
                Delete routine
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={() => leaving.pass(() => onSave(draft))}>Save</Button>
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
        mainMinWidth={SHEET_WIDTH * PREVIEW_ZOOM}
        sidebar={
          <>
            <ItemList items={items} onEdit={setDraft} />
            <ExercisePicker routine={draft} builtIn={exercises.builtIn} own={exercises.own.map((o) => o.exercise)} onAdd={(exercise) => setDraft((d) => addItem(d, exercise))} />
          </>
        }
      >
        {/* A live preview of the routine sheet, in the middle of its room and filling its height with paper. */}
        <div className="flex min-w-0 flex-1 justify-center">
          <div className="min-h-0 max-w-full overflow-auto rounded-lg bg-paper">
            {/* zoom, unlike a transform, also shrinks the room the sheet takes, so the preview can scroll. */}
            <div style={{ zoom: PREVIEW_ZOOM }}>
              <RoutineSheet routine={draft} find={exercises.find} />
            </div>
          </div>
        </div>
      </SidebarLayout>
    </div>
  )
}
