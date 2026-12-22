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
import { type Routine, routineName, routinesUsing } from './model'
import type { RoutineStore } from './store'

/** A delete that waits for its answer: the exercise, and the routines that use it. */
interface Asked {
  exercise: Exercise
  usedIn: Routine[]
}

/**
 * Deleting one of the user's exercises. One that no routine uses goes at once. One that routines use goes
 * only after `warning`, which lists them, and takes its items in those routines with it.
 */
export function useDeleteExercise(exercises: ExerciseStore, routines: RoutineStore) {
  // Kept after the answer, so the texts stay while the dialog closes.
  const [asked, setAsked] = useState<Asked>()
  const [open, setOpen] = useState(false)

  const remove = (id: string) => {
    const exercise = exercises.find(id)
    const usedIn = routinesUsing(routines.routines, id)
    if (!exercise || usedIn.length === 0) return exercises.remove(id)
    setAsked({ exercise, usedIn })
    setOpen(true)
  }

  /** Both in one go, so the exercises are written first and the routines right after them. */
  const confirm = (id: string) => {
    exercises.remove(id)
    routines.removeExercise(id)
    setOpen(false)
  }

  const warning = asked && (
    <AlertDialog open={open} onOpenChange={(next) => !next && setOpen(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete "{asked.exercise.title}"?</AlertDialogTitle>
          {/* A list cannot stand inside the paragraph that a description is by default. */}
          <AlertDialogDescription render={<div />} className="flex w-full flex-col gap-2">
            <p>{asked.usedIn.length === 1 ? 'The exercise goes, also from the routine that uses it:' : 'The exercise goes, also from the routines that use it:'}</p>
            {/* Many routines scroll inside the dialog, as in shadcn's example of a dialog with long content. */}
            <ul className="max-h-48 list-disc overflow-y-auto pl-5 text-left text-fg">
              {asked.usedIn.map((routine) => (
                <li key={routine.id}>{routineName(routine)}</li>
              ))}
            </ul>
            <p>{asked.usedIn.length === 1 ? 'The routine itself stays.' : 'The routines themselves stay.'}</p>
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
