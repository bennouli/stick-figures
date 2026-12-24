import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { Exercise } from '../exercise/model'
import type { StoredExercise } from '../exercise/store'
import type { UserSettings } from '../store/content'
import { deviceStore } from '../store/deviceStore'
import { type OnTopOf, useMaySave } from '../store/editing'
import { changingUserSetting, userSettings } from '../store/userSettings'
import { canRedo, canUndo, editorReducer, initEditor, isDirty } from './editorState'
import { copyExercise, normalize } from './sheet'

/** Where the device remembers whether the dock is shown. It is a device setting: it stays in localStorage (rule E10). */
const CONTROLS_KEY = 'stick-figures.editor.controls'

/**
 * Stores a user setting when the user changes it, and at no other time: not because an editor opens, and
 * not because the setting changes elsewhere while this editor is open (rules E7 and E8).
 */
function useStoredSetting<K extends keyof UserSettings>(name: K, value: UserSettings[K]) {
  // What this editor opened with, and after that what it stored last.
  const known = useRef(value)
  useEffect(() => {
    if (known.current === value) return
    known.current = value
    deviceStore().change(changingUserSetting(name, value, Date.now()))
  }, [name, value])
}

/** Inputs keep their own undo; the editor's keys stay out of their way. */
const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))

/** Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z and Ctrl+Y redo. */
function historyKey(e: KeyboardEvent): 'undo' | 'redo' | null {
  if (!(e.ctrlKey || e.metaKey) || isTyping(e.target)) return null
  const k = e.key.toLowerCase()
  if (k === 'z') return e.shiftKey ? 'redo' : 'undo'
  return k === 'y' ? 'redo' : null
}

/** Undoes and redoes with the keyboard, but not while the user types into a field (`historyKey`). */
function useHistoryKeys(dispatch: (action: { type: 'undo' | 'redo' }) => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const type = historyKey(e)
      if (!type) return
      e.preventDefault()
      dispatch({ type })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch])
}

/**
 * What the editor hands over to be stored: the exercise, and whether the editor has unsaved changes at
 * that moment, as it says itself. What to make of a Save without any is for the store (rule Y17).
 */
export type OnSave = (item: StoredExercise, changed: boolean) => void

/**
 * All sheet editor state and actions; the UI parts only render it and dispatch.
 *
 * `onTopOf` says that `initial` is not the saved document, but unsaved changes on top of another one: on
 * the account's version of an exercise whose swap the editor opens (rule W6). When it is handed in anew
 * while the editor is open, what is on the sheet stays as it is and is unsaved changes on top of that one
 * from then on (rule W12).
 */
export function useSheetEditor(initial: Exercise, onSave: OnSave, justSaved = false, onTopOf?: OnTopOf<Exercise>) {
  // The user settings are read once, when the editor opens. What changes them elsewhere after that does
  // not reach this editor (rule E8).
  const [state, dispatch] = useReducer(editorReducer, initial, (ex) => initEditor(ex, userSettings(deviceStore().records()), justSaved, onTopOf?.saved))
  // What was handed in last. The same one again says nothing new: the editor may have saved since.
  const [told, setTold] = useState(onTopOf)
  if (onTopOf !== told) {
    setTold(onTopOf)
    if (onTopOf) dispatch({ type: 'onTopOf', saved: onTopOf.saved })
  }
  const [controls, setControls] = useState(() => localStorage.getItem(CONTROLS_KEY) !== 'hidden')

  useStoredSetting('autofill', state.autofill)
  useStoredSetting('voices', state.voices)
  useEffect(() => localStorage.setItem(CONTROLS_KEY, controls ? 'shown' : 'hidden'), [controls])

  useHistoryKeys(dispatch)

  const maySave = useMaySave()
  /** Hands over what is to be stored, if anything may be saved. Gives whether it did: otherwise nothing is saved, and nobody may say so (rule D8). */
  const store = (doc: Exercise, changed: boolean) => {
    if (maySave) onSave({ exercise: normalize(doc), source: { editor: 'sheet', doc } }, changed)
    return maySave
  }

  const save = () => {
    if (store(state.ex, isDirty(state))) dispatch({ type: 'saved' })
  }

  /**
   * Saves what is on the sheet as another exercise, under `id`. The one being edited stays as it was saved.
   * The copy is told apart by its title: a new one if it was given one, else the old one marked as a copy.
   * With nothing saved there is no old title to tell, and it is marked. Gives whether it was saved.
   */
  const saveCopy = (id: string) => {
    const copy = copyExercise(state.ex, id)
    // A copy is a new exercise: there is always something to save.
    const retitled = state.saved !== null && state.ex.title !== state.saved.title
    return store(retitled ? { ...copy, title: state.ex.title } : copy, true)
  }

  return {
    state,
    dispatch,
    maySave,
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
