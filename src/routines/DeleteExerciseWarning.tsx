import { useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import type { Exercise } from '../exercise/model'
import type { ExerciseStore } from '../exercise/store'
import { type Routine, routinesUsing } from './model'
import type { RoutineStore } from './store'
import { UsedByList } from './UsedByList'

/** A delete that was asked about: the exercise, and the routines that used it when the question came up or was answered. */
interface Asked {
  exercise: Exercise
  usedBy: Routine[]
}

/**
 * Deleting one of the user's exercises. One that no routine uses goes at once. One that routines use goes
 * only after `warning`, which lists them, and takes its items in those routines with it.
 */
export function useDeleteExercise(exerciseStore: ExerciseStore, routineStore: RoutineStore) {
  // Kept after the answer, so the texts stay while the dialog closes.
  const [asked, setAsked] = useState<Asked>()
  const [open, setOpen] = useState(false)
  // Until the answer the list follows the routines: another tab may let one more of them use the exercise, or one fewer.
  const usedBy = asked && (open ? routinesUsing(routineStore.routines, asked.exercise.id) : asked.usedBy)

  const remove = (id: string) => {
    const exercise = exerciseStore.find(id)
    const usedBy = routinesUsing(routineStore.routines, id)
    if (!exercise || usedBy.length === 0) return exerciseStore.remove(id)
    setAsked({ exercise, usedBy })
    setOpen(true)
  }

  const close = () => {
    setAsked(asked && usedBy && { ...asked, usedBy })
    setOpen(false)
  }

  /** Both in one go, so the exercises are written first and the routines right after them. */
  const confirm = (id: string) => {
    exerciseStore.remove(id)
    routineStore.removeExercise(id)
    close()
  }

  const warning = asked && usedBy && (
    <AlertDialog open={open} onOpenChange={(next) => !next && close()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete "{asked.exercise.title}"?</AlertDialogTitle>
          {/* A list cannot stand inside the paragraph that a description is by default. */}
          <AlertDialogDescription render={<div />} className="flex w-full flex-col gap-2">
            {usedBy.length === 0 ? (
              <p>The exercise goes. No routine uses it any more.</p>
            ) : (
              <>
                <p>{usedBy.length === 1 ? 'The exercise goes, also from the routine that uses it:' : 'The exercise goes, also from the routines that use it:'}</p>
                {/* Many routines scroll inside the dialog, as in shadcn's example of a dialog with long content. */}
                <UsedByList usedBy={usedBy} className="max-h-48 text-left text-fg" />
                <p>{usedBy.length === 1 ? 'The routine itself stays.' : 'The routines themselves stay.'}</p>
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => confirm(asked.exercise.id)}>
            Delete exercise
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { remove, warning }
}
