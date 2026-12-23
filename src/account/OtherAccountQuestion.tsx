import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FieldError } from '@/components/ui/field'
import { takeOver, turnAway } from './account'
import type { Unanswered } from './server'
import { type NotRemoved, notRemoved, notSignedOut, otherAccountQuestion } from './texts'
import { useRequest } from './useRequest'

interface Props {
  /** The address of the account whose data the device holds. */
  earlier: string
  /** The address of the account that waits. */
  signingIn: string
  /** How many changes would be lost. */
  neverSent: number
}

/**
 * The question before another account takes the device over (rule A10). It is there for as long as an account
 * waits, which the device remembers: so it is there again after a reload, and gone once any tab has
 * answered it.
 *
 * Cancel needs the server, so the user has to be able to leave the question unanswered: closing the dialog
 * answers nothing. The question then stands on the page, from where it is opened again.
 */
export function OtherAccountQuestion({ earlier, signingIn, neverSent }: Props) {
  const [open, setOpen] = useState(true)
  const { busy, why, made } = useRequest<Unanswered | NotRemoved>()
  const question = otherAccountQuestion(earlier, signingIn, neverSent).map((paragraph) => <p key={paragraph}>{paragraph}</p>)
  const problem = <FieldError>{why && (why === 'not-removed' ? notRemoved(why) : notSignedOut(why))}</FieldError>
  return (
    <>
      <div className="flex flex-col items-start gap-4 break-words">
        {question}
        <Button className="min-h-11 px-4" onClick={() => setOpen(true)}>
          Answer
        </Button>
        {!open && problem}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            {/* Room for the button that closes the dialog. */}
            <DialogTitle className="pr-8 leading-snug break-words">Sign in as {signingIn}?</DialogTitle>
            <DialogDescription render={<div />} className="flex flex-col gap-2 break-words">
              {question}
            </DialogDescription>
            {problem}
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="min-h-11 px-4" disabled={busy} onClick={() => made(turnAway())}>
              Cancel
            </Button>
            <Button variant="destructive" className="min-h-11 px-4" disabled={busy} onClick={() => made(takeOver(neverSent))}>
              Remove and sign in
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
