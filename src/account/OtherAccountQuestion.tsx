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
import { takeOver, turnAway } from './account'
import { otherAccountQuestion } from './texts'

interface Props {
  /** The address of the account whose data the device holds. */
  earlier: string
  /** The address of the account that waits. */
  signingIn: string
  /** How many changes would be lost. */
  neverSent: number
}

/**
 * The question before another account takes the device over (rule A10). It is open for as long as an account
 * waits, which the device remembers: so it is there again after a reload, and gone once any tab has
 * answered it. Closing it any other way is Cancel.
 */
export function OtherAccountQuestion({ earlier, signingIn, neverSent }: Props) {
  const [answered, setAnswered] = useState(false)
  const answer = (carryOut: () => Promise<void>) => {
    if (answered) return
    setAnswered(true)
    void carryOut()
  }
  return (
    <AlertDialog open onOpenChange={() => answer(turnAway)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="max-w-full break-words">Sign in as {signingIn}?</AlertDialogTitle>
          <AlertDialogDescription render={<div />} className="flex w-full flex-col gap-2 break-words">
            {otherAccountQuestion(earlier, signingIn, neverSent).map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11 px-4" disabled={answered}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="min-h-11 px-4" disabled={answered} onClick={() => answer(takeOver)}>
            Remove and sign in
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
