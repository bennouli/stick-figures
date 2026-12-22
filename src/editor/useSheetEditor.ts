import { useCallback, useEffect, useReducer, useState } from 'react'
import type { Exercise } from '../exercise/model'
import type { StoredExercise } from '../exercise/store'
import { canRedo, canUndo, editorReducer, type EditorSettings, initEditor, isDirty } from './editorState'
import { copyExercise, normalize } from './sheet'

const AUTOFILL_KEY = 'stick-figures.editor.autofill'
const VOICES_KEY = 'stick-figures.editor.voices'
const CONTROLS_KEY = 'stick-figures.editor.controls'

const storedSettings = (): EditorSettings => ({
  autofill: localStorage.getItem(AUTOFILL_KEY) !== 'false',
  voices: localStorage.getItem(VOICES_KEY) === 'separate' ? 'separate' : 'single',
})

/** Inputs keep their own undo; the editor's keys stay out of their way. */
const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))

/** Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z and Ctrl+Y redo. */
function historyKey(e: KeyboardEvent): 'undo' | 'redo' | null {
  if (!(e.ctrlKey || e.metaKey) || isTyping(e.target)) return null
  const k = e.key.toLowerCase()
  if (k === 'z') return e.shiftKey ? 'redo' : 'undo'
  return k === 'y' ? 'redo' : null
}

/** All sheet editor state and actions; the UI parts only render it and dispatch. */
export function useSheetEditor(initial: Exercise, onSave: (item: StoredExercise) => void, justSaved = false) {
  const [state, dispatch] = useReducer(editorReducer, initial, (ex) => initEditor(ex, storedSettings(), justSaved))
  const [controls, setControls] = useState(() => localStorage.getItem(CONTROLS_KEY) !== 'hidden')

  useEffect(() => localStorage.setItem(AUTOFILL_KEY, String(state.autofill)), [state.autofill])
  useEffect(() => localStorage.setItem(VOICES_KEY, state.voices), [state.voices])
  useEffect(() => localStorage.setItem(CONTROLS_KEY, controls ? 'shown' : 'hidden'), [controls])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const type = historyKey(e)
      if (!type) return
      e.preventDefault()
      dispatch({ type })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const store = (doc: Exercise) => onSave({ exercise: normalize(doc), source: { editor: 'sheet', doc } })

  const save = () => {
    store(state.ex)
    dispatch({ type: 'saved' })
  }

  /**
   * Saves what is on the sheet as another exercise, under `id`. The one being edited stays as it was saved.
   * The copy is told apart by its title: a new one if it was given one, else the old one marked as a copy.
   */
  const saveCopy = (id: string) => {
    const copy = copyExercise(state.ex, id)
    store(state.ex.title === state.saved.title ? copy : { ...copy, title: state.ex.title })
  }

  return {
    state,
    dispatch,
    save,
    saveCopy,
    dirty: isDirty(state),
    canUndo: canUndo(state),
    canRedo: canRedo(state),
    controls,
    toggleControls: useCallback(() => setControls((v) => !v), []),
  }
}

export type SheetEditor = ReturnType<typeof useSheetEditor>
