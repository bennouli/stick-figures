import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { Exercise } from '../exercise/model'
import { PlaybackSettingsPopover } from '../playback/PlaybackSettingsPopover'
import { PlayButton } from '../playback/PlayButton'
import type { PlaybackControls } from '../playback/usePlayback'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'

/** The slot App renders at the right of the header. */
export const HEADER_SLOT_ID = 'header-actions'

interface Props {
  /** What is on the sheet, which `playback` plays. */
  exercise: Exercise
  playback: PlaybackControls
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

/**
 * Play with its settings, then undo, redo, save, settings and close, rendered into the app header. On a phone those
 * are two items of the header: Play is beside the logo, where there is room for it, and the others have their own row.
 */
export function HeaderActions(props: Props) {
  const [slot] = useState(() => document.getElementById(HEADER_SLOT_ID))
  const actions = (
    <>
      <span className="ml-auto flex items-center gap-1.5 sm:ml-0">
        <PlayButton playback={props.playback} iconOnly className="h-11 w-10 rounded-xl" />
        <PlaybackSettingsPopover exercise={props.exercise} className="h-11 w-10 rounded-xl" />
      </span>
      <span className="order-1 ml-auto flex items-center gap-1.5 sm:order-none sm:ml-0">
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
    </>
  )
  return slot ? createPortal(actions, slot) : actions
}
