import { clsx } from 'clsx'
import { useState } from 'react'
import type { Exercise } from '../exercise/model'
import type { StoredExercise } from '../exercise/store'
import { Dock } from './Dock'
import { ConfirmDiscard, SettingsModal } from './EditorModals'
import { HeaderActions } from './HeaderActions'
import { SheetSurface } from './SheetSurface'
import { Toolbar } from './Toolbar'
import { useSheetEditor } from './useSheetEditor'

interface Props {
  initial: Exercise
  onSave: (item: StoredExercise) => void
  onClose: () => void
}

/** Write drum exercises on the rendered sheet: toolbar, sheet and dock fill the screen below the header. */
export default function SheetEditor({ initial, onSave, onClose }: Props) {
  const editor = useSheetEditor(initial, onSave)
  const { state, dispatch } = editor
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)

  return (
    // The page never scrolls; the sheet and the dock do. Without the dock the sheet runs to the bottom padding.
    <div className={clsx('flex h-full min-h-0 flex-col gap-3 page-px', !editor.controls && 'page-pb')}>
      <HeaderActions
        canUndo={editor.canUndo}
        canRedo={editor.canRedo}
        saved={state.justSaved}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        onSave={editor.save}
        onSettings={() => setSettingsOpen(true)}
        onClose={() => (editor.dirty ? setConfirmClose(true) : onClose())}
      />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} state={state} dispatch={dispatch} />
      <ConfirmDiscard open={confirmClose} title={state.ex.title} onCancel={() => setConfirmClose(false)} onDiscard={onClose} />
      <Toolbar state={state} dispatch={dispatch} />
      <SheetSurface
        ex={state.ex}
        voices={state.voices}
        cursor={state.cursor}
        onSelect={(cursor) => dispatch({ type: 'select', cursor })}
        controls={editor.controls}
        onToggleControls={editor.toggleControls}
      />
      {editor.controls && <Dock state={state} dispatch={dispatch} />}
    </div>
  )
}
