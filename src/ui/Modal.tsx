import { clsx } from 'clsx'
import { type ReactNode, useId } from 'react'
import { createPortal } from 'react-dom'
import { useEscape } from './useEscape'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  role?: 'dialog' | 'alertdialog'
  className?: string
  children: ReactNode
}

/** A centered dialog over a dimmed backdrop. Closes on a backdrop click and on Escape. */
export function Modal({ open, onClose, title, role = 'dialog', className, children }: ModalProps) {
  const titleId = useId()
  useEscape(open, onClose)
  if (!open) return null
  return createPortal(
    <div
      data-testid="modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4"
      onClick={onClose}
    >
      <div
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        className={clsx(
          'flex w-full max-w-md flex-col gap-4 rounded-2xl border border-border bg-surface p-5 shadow-2xl',
          className,
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="text-lg font-bold">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body,
  )
}
