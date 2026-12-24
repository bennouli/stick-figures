import { clsx } from 'clsx'
import { useMemo, useState } from 'react'
import type { Exercise } from '../exercise/model'
import { passing, useConfirmLeave } from '../lib/useConfirmLeave'
import type { Routine } from '../routines/model'
import type { OnTopOf } from '../store/editing'
import { Dock } from './Dock'
import { ConfirmDiscard, SettingsModal } from './EditorModals'
import { HeaderActions } from './HeaderActions'
import { SaveWarning } from './SaveWarning'
import { newExerciseId, normalize } from './sheet'
import { SheetSurface } from './SheetSurface'
import { Toolbar } from './Toolbar'
import { useEditorPlayback } from './useEditorPlayback'
import { type OnSave, useSheetEditor } from './useSheetEditor'

interface Props {
  initial: Exercise
  /**
   * `initial` is unsaved changes on top of another exercise. When it is handed in anew later, what is on the
   * sheet is (see `useSheetEditor`).
   */
  onTopOf?: OnTopOf<Exercise>
  onSave: OnSave
  onClose: () => void
  /** `initial` was saved on the way here, so Save starts out saying so. */
  justSaved?: boolean
  /** The routines that use this exercise. Saving it changes them too, so Save asks first. */
  usedBy?: Routine[]
  /** The exercise was saved as a new copy with this id, which the editor carries on with. */
  onSavedCopy?: (id: string) => void
}

/** Write drum exercises on the rendered sheet: toolbar, sheet and dock fill the screen below the header. */
export default function SheetEditor({ initial, onTopOf, onSave, onClose, justSaved, usedBy = [], onSavedCopy }: Props) {
  const editor = useSheetEditor(initial, onSave, justSaved, onTopOf)
  const { state, dispatch } = editor
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [warning, setWarning] = useState(false)
  const leaving = useConfirmLeave(editor.dirty)
  const written = useMemo(() => normalize(state.ex), [state.ex])
  const playback = useEditorPlayback(written, state.cursor.measure)

  const overwrite = () => {
    setWarning(false)
    editor.save()
  }

  const saveCopy = () => {
    const id = newExerciseId()
    setWarning(false)
    // The changes are in the copy then, so going on to it is not a way off the page to ask about.
    if (editor.saveCopy(id)) passing(() => onSavedCopy?.(id))
  }

  return (
    // The page never scrolls; the sheet and the dock do. Without the dock the sheet runs to the bottom padding.
    <div className={clsx('flex h-full min-h-0 flex-col gap-3 page-px', !editor.controls && 'page-pb')}>
      <HeaderActions
        exercise={written}
        playback={playback}
        canUndo={editor.canUndo}
        canRedo={editor.canRedo}
        saved={state.justSaved}
        maySave={editor.maySave}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        onSave={usedBy.length > 0 ? () => setWarning(true) : editor.save}
        onSettings={() => setSettingsOpen(true)}
        onClose={onClose}
      />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} state={state} dispatch={dispatch} />
      <ConfirmDiscard open={leaving.asking} title={state.ex.title} onCancel={leaving.stay} onDiscard={leaving.leave} />
      <SaveWarning open={warning && editor.maySave} usedBy={usedBy} onCancel={() => setWarning(false)} onOverwrite={overwrite} onSaveCopy={saveCopy} />
      <Toolbar state={state} dispatch={dispatch} />
      <SheetSurface
        ex={state.ex}
        voices={state.voices}
        cursor={state.cursor}
        onSelect={(cursor) => dispatch({ type: 'select', cursor })}
        playback={playback}
        controls={editor.controls}
        onToggleControls={editor.toggleControls}
      />
      {editor.controls && <Dock state={state} dispatch={dispatch} />}
    </div>
  )
}
