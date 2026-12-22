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
import type { Routine } from '../routines/model'
import { UsedByList } from '../routines/UsedByList'

interface Props {
  open: boolean
  /** The routines that use the exercise being saved. */
  usedBy: Routine[]
  /** Backs out: nothing is saved. */
  onCancel: () => void
  /** Saves the exercise under its id: the routines change with it. */
  onOverwrite: () => void
  /** Saves a new exercise and leaves this one as it was: the routines keep it. */
  onSaveCopy: () => void
}

/**
 * Asked before an exercise that routines use is saved: a routine item points at its exercise, so the
 * save would change those routines too.
 */
export function SaveWarning({ open, usedBy, onCancel, onOverwrite, onSaveCopy }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Routines use this exercise</AlertDialogTitle>
          <AlertDialogDescription>Overwriting changes it in each routine listed here. A new copy leaves the routines as they are.</AlertDialogDescription>
        </AlertDialogHeader>
        <UsedByList usedBy={usedBy} aria-label="Routines that use this exercise" className="flex max-h-40 flex-col gap-1 text-sm" />
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="outline" onClick={onSaveCopy}>
            Save as a new copy
          </AlertDialogAction>
          <AlertDialogAction onClick={onOverwrite}>Overwrite</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
