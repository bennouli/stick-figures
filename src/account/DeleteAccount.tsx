import { useState } from 'react'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import type { Connected } from '../store/device'
import { useRecords } from '../store/useRecords'
import { deleteAccount, letBe, requestCode, type SignedIn } from './account'
import { afterEntering, type CodeStep, type Deleting, forgetCodeStep } from './codeStep'
import { EnterCode } from './EnterCode'
import { swapsDiscarded } from './status'
import { confirmWithCode, deletingAccount, NOT_DELETED, NOT_DELETED_SESSION_ENDED, NOT_FORGOTTEN, notDeleted, WHY, type Why } from './texts'
import { useCodeStep } from './useCodeStep'
import { useOnline } from './useOnline'
import { useRequest } from './useRequest'

/**
 * What came of confirming. `step`: a code was sent, and has to be entered first. `over`: the account is gone, or
 * the session has ended, and this says so. The device shows that by itself, unless it could not store it.
 * Neither: the account is gone and so is this part of the page, or the dialog has a new number of swaps to say.
 */
type Confirmed = { ok: true; step?: CodeStep; over?: string } | { ok: false; why: Why }

/** Deletes the account. With a sign-in that is older than 24 hours a code is sent in place of that (rule A16). */
async function confirm({ account, email }: Connected, told: number): Promise<Confirmed> {
  const came = await deleteAccount(account, told)
  if (came.ok) return came
  if (came.why === 'old-session') return requestCode(email, { account, told })
  if (came.why === 'more-swaps') return { ok: true }
  if (came.why === 'not-forgotten') return { ok: true, over: NOT_FORGOTTEN }
  return came.why === 'no-session' ? { ok: true, over: NOT_DELETED_SESSION_ENDED } : { ok: false, why: came.why }
}

type DeletingStep = CodeStep & { deleting: Deleting }

/** Whether the code of a step is entered to delete this account. The device can be connected to another one since, also with the same address. */
const deletes = (step: CodeStep | undefined, account: string): step is DeletingStep => step?.deleting?.account === account

/** What the page and the dialog say when a request to delete the account never arrived (rule A19). */
const missed = ({ session }: Connected) => (session === 'missed' ? NOT_DELETED : undefined)

/** What the dialog says went wrong when it was confirmed last. */
const problem = (connected: Connected, why: Why | undefined) => missed(connected) ?? (why && notDeleted(why))

/**
 * How far the user has come with deleting the account, and what takes them further. While a request is on its
 * way the dialog stays: what is cancelled then would go on nonetheless.
 */
function useDeleting(connected: Connected) {
  const [remembered, go] = useCodeStep('deleting')
  const step = deletes(remembered, connected.account) ? remembered : undefined
  const [open, setOpen] = useState(step !== undefined)
  const [over, setOver] = useState<string>()
  const request = useRequest()

  const ask = () => {
    request.settled()
    go(undefined)
    setOpen(true)
  }
  const close = () => {
    if (request.busy) return
    // The dialog keeps what it shows until it is gone: only the device forgets the step at once.
    forgetCodeStep()
    setOpen(false)
    if (connected.session === 'missed') void letBe()
  }
  const goOn = async (told: number) => {
    const came = await request.made(confirm(connected, told))
    if (!came.ok) return
    if (came.step) go(came.step)
    if (came.over) {
      setOver(came.over)
      setOpen(false)
    }
  }
  const entered = (at: DeletingStep, came: SignedIn) => {
    go(afterEntering(at, came))
    if (came.ok) void goOn(at.deleting.told)
  }
  return { step, open, over, request, ask, close, goOn, entered, sent: go }
}

const Title = () => <AlertDialogTitle>Delete account?</AlertDialogTitle>

/** What the dialog asks first (rule A15). `problem` is why it was not done, if it was confirmed before. */
function Question({ swaps, problem, busy, onConfirm }: { swaps: number; problem: string | undefined; busy: boolean; onConfirm: () => void }) {
  return (
    <>
      <AlertDialogHeader>
        <Title />
        <AlertDialogDescription render={<div />} className="flex flex-col gap-2">
          {deletingAccount(swaps).map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <FieldError>{problem}</FieldError>
      <AlertDialogFooter>
        <AlertDialogCancel className="min-h-11 px-4" disabled={busy}>
          Cancel
        </AlertDialogCancel>
        <AlertDialogAction variant="destructive" className="min-h-11 px-4" disabled={busy} onClick={onConfirm}>
          Delete account
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}

/**
 * Deleting the account (rules A15 and A16), which only the server can do: without a network the button is
 * disabled and a line says why. The dialog says what is deleted and what stays. With a sign-in that is too
 * old it goes on to the step at which a code is entered, which is there again after a reload.
 *
 * Once the account is deleted the device is connected to none, and the page has no place for this any more.
 */
export function DeleteAccount({ connected }: { connected: Connected }) {
  const online = useOnline()
  const swaps = swapsDiscarded(useRecords())
  const { step, open, over, request, ask, close, goOn, entered, sent } = useDeleting(connected)
  return (
    <div className="flex flex-col gap-2">
      <Button variant="destructive" className="min-h-11 self-start px-4" disabled={!online || over !== undefined} onClick={ask}>
        Delete account
      </Button>
      {!online && <p className="text-sm text-fg-muted">{WHY['no-answer']}</p>}
      {!open && <FieldError>{over ?? missed(connected)}</FieldError>}
      <AlertDialog open={open} onOpenChange={close}>
        <AlertDialogContent>
          {step ? (
            <>
              <Title />
              <EnterCode step={step} says={confirmWithCode} send="Delete account" destructive request={request} onEntered={(came) => entered(step, came)} onSent={sent} leave="Cancel" onLeave={close} />
            </>
          ) : (
            <Question swaps={swaps} problem={problem(connected, request.why)} busy={request.busy} onConfirm={() => goOn(swaps)} />
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
