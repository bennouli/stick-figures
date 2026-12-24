import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'

/** The slot App renders at the right of the header. */
export const HEADER_SLOT_ID = 'header-actions'

interface Props {
  canUndo: boolean
  canRedo: boolean
  saved: boolean
  /** Whether Save can be pressed (`useMaySave`). */
  maySave: boolean
  onUndo: () => void
  onRedo: () => void
  onSave: () => void
  onSettings: () => void
  onClose: () => void
}

const icon = 'min-h-11 px-3 py-1.5 text-xl leading-none'

/** Undo, redo, save, settings and close, rendered into the app header. */
export function HeaderActions(props: Props) {
  const [slot] = useState(() => document.getElementById(HEADER_SLOT_ID))
  const actions = (
    <span className="flex items-center gap-1.5">
      <IconButton label="Undo" className={icon} disabled={!props.canUndo} onClick={props.onUndo}>
        ↶
      </IconButton>
      <IconButton label="Redo" className={icon} disabled={!props.canRedo} onClick={props.onRedo}>
        ↷
      </IconButton>
      <Button variant="primary" className="min-h-11 px-4.5 py-2.5 font-semibold" disabled={!props.maySave} onClick={props.onSave}>
        {props.saved ? 'Saved ✓' : 'Save'}
      </Button>
      <IconButton label="Exercise settings" aria-haspopup="dialog" className={icon} onClick={props.onSettings}>
        ⚙
      </IconButton>
      <IconButton label="Close editor" className={icon} onClick={props.onClose}>
        ✕
      </IconButton>
    </span>
  )
  return slot ? createPortal(actions, slot) : actions
}
