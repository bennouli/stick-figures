import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { Swap } from '../store/held'
import { isSavedAt } from '../sync/protocol'

export interface SwapQuestionProps {
  /** What the exercise or the routine is called where it is listed: its title, or its name. */
  name: string
  /** The swap that is asked about. Only its times are shown, and whether the account has a version. */
  swap: Swap<unknown>
  /** “Open the account’s”. Not offered when the account has no version. */
  onOpenAccounts: () => void
  /** “Open this device’s”. */
  onOpenDevices: () => void
  /** “Discard this device’s”. */
  onDiscard: () => void
  /** The question was closed without choosing: with Escape, a tap beside it, or its close button. */
  onClose: () => void
}

/** A time in the browser's own date and time format (rule W16). */
const format = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** When a version was saved. A number that there is no date for is no time that can be shown. */
function Saved({ at }: { at: number }) {
  if (!isSavedAt(at)) return <>Time unknown</>
  return <time dateTime={new Date(at).toISOString()}>{format.format(at)}</time>
}

/** One version in the question: which it is, and when it was saved. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-4">
      <dt className="w-32 shrink-0 text-fg-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/**
 * The swap question, for an exercise and for a routine alike (rules W4 and W9): which version to open, or
 * to discard this device's. It is open for as long as it is drawn, and what an answer means is for whoever
 * draws it. With no account's version it says that the account deleted the exercise or routine, and
 * offers the two choices that are left.
 */
export function SwapQuestion({ name, swap, onOpenAccounts, onOpenDevices, onDiscard, onClose }: SwapQuestionProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* As wide as the three buttons beside each other need. */}
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug">
            {swap.account ? `‘${name}’ has a version on this device that was never sent` : `‘${name}’ was deleted on another device. This device has a version that was never sent.`}
          </DialogTitle>
        </DialogHeader>
        <dl className="flex flex-col gap-1.5">
          {swap.account ? (
            <Row label="In your account">
              <Saved at={swap.account.savedAt} />
            </Row>
          ) : (
            swap.deletedAt !== null && (
              <Row label="Deleted">
                <Saved at={swap.deletedAt} />
              </Row>
            )
          )}
          <Row label="On this device">
            <Saved at={swap.device.savedAt} /> <span className="text-fg-muted">not sent</span>
          </Row>
        </dl>
        <DialogFooter className="flex-col sm:flex-row">
          {swap.account && (
            <Button variant="secondary" size="touch" onClick={onOpenAccounts}>
              Open the account’s
            </Button>
          )}
          <Button variant="secondary" size="touch" onClick={onOpenDevices}>
            Open this device’s
          </Button>
          <Button variant="destructive" size="touch" onClick={onDiscard}>
            Discard this device’s
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
