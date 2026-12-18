import { clsx } from 'clsx'
import type { ComponentProps } from 'react'
import { useEscape } from './useEscape'

export interface PopoverProps extends ComponentProps<'div'> {
  open: boolean
  onClose: () => void
}

/**
 * A panel below its anchor. Place it next to the trigger inside a `relative`
 * wrapper. Closes on Escape and when pressing anywhere outside it.
 */
export function Popover({ open, onClose, className, ...props }: PopoverProps) {
  useEscape(open, onClose)
  if (!open) return null
  return (
    <>
      <div data-testid="popover-backdrop" className="fixed inset-0 z-40" onPointerDown={onClose} />
      <div
        className={clsx(
          'absolute top-full left-0 z-40 mt-2 flex gap-1.5 rounded-xl border border-border bg-surface p-1.5 shadow-lg',
          className,
        )}
        {...props}
      />
    </>
  )
}
