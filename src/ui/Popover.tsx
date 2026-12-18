import { clsx } from 'clsx'
import type { ComponentProps } from 'react'
import { useEscape } from './useEscape'

const ALIGN = {
  start: 'left-0',
  center: 'left-1/2 -translate-x-1/2',
}

export interface PopoverProps extends ComponentProps<'div'> {
  open: boolean
  onClose: () => void
  /** Which part of the anchor the panel lines up with. */
  align?: keyof typeof ALIGN
}

/**
 * A panel below its anchor. Place it next to the trigger inside a `relative`
 * wrapper. Closes on Escape and when pressing anywhere outside it.
 */
export function Popover({ open, onClose, align = 'start', className, ...props }: PopoverProps) {
  useEscape(open, onClose)
  if (!open) return null
  return (
    <>
      <div data-testid="popover-backdrop" className="fixed inset-0 z-40" onPointerDown={onClose} />
      <div
        className={clsx(
          'absolute top-full z-40 mt-2 flex gap-1.5 rounded-xl border border-border bg-surface p-1.5 shadow-lg',
          ALIGN[align],
          className,
        )}
        {...props}
      />
    </>
  )
}
