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
import { Button } from '@/components/ui/button'

interface Props {
  /** What the button says. */
  children: string
  /** How many changes on the device were never sent, and are lost with the account's data. */
  neverSent: number
  /** What the warning says of so many. */
  warning: (neverSent: number) => string
  /** What the button of the warning says that goes on nonetheless. */
  anyway: string
  disabled?: boolean
  onPress: () => void
}

/**
 * A button that removes the account's data from the device. With changes that were never sent it warns first
 * (rules A13 and P5). The warning says how many there are at that moment, and closes by itself when they
 * have been sent after all.
 */
export function LosingButton({ children, neverSent, warning, anyway, disabled, onPress }: Props) {
  const [asked, setAsked] = useState(false)
  const goOn = () => {
    setAsked(false)
    onPress()
  }
  return (
    <>
      <Button variant="secondary" className="min-h-11 self-start px-4" disabled={disabled} onClick={() => (neverSent > 0 ? setAsked(true) : onPress())}>
        {children}
      </Button>
      <AlertDialog open={asked && neverSent > 0} onOpenChange={setAsked}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{children}?</AlertDialogTitle>
            <AlertDialogDescription>{warning(neverSent)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11 px-4">Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" className="min-h-11 px-4" onClick={goOn}>
              {anyway}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
