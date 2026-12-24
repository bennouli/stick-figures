import type { ReactNode, RefObject } from 'react'
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/** What has the focus when a step comes up, since the button that was pressed is gone: its title, or what it has to say first. */
export type StepFocus = RefObject<HTMLElement | null>

interface Props {
  title: string
  description?: ReactNode
  /** Left out when the step has something to say, which gets the focus instead. */
  focus?: StepFocus
  children: ReactNode
}

/** One step of the Sounds dialog. */
export function Step({ title, description, focus, children }: Props) {
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle ref={focus as RefObject<HTMLHeadingElement | null>} tabIndex={-1} className="leading-snug wrap-anywhere outline-none">
          {title}
        </DialogTitle>
        {description && <DialogDescription className="wrap-anywhere">{description}</DialogDescription>}
      </DialogHeader>
      {children}
    </>
  )
}

/** The part of a step that scrolls. It reaches to the edges of the dialog, so that rings of focus are not cut off. */
export const Scrolled = ({ children }: { children: ReactNode }) => <div className="-mx-4 min-h-0 overflow-y-auto overscroll-contain px-4">{children}</div>

/** Why something did not work, in the words of whoever knows. */
export function Problem({ focus, children }: { focus: StepFocus; children: ReactNode }) {
  return (
    <p ref={focus as RefObject<HTMLParagraphElement | null>} tabIndex={-1} role="alert" className="shrink-0 rounded-md bg-danger-soft px-3 py-2 wrap-anywhere text-fg outline-none">
      {children}
    </p>
  )
}
