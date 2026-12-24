import { act, render, renderHook } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Exercise } from '../../exercise/model'
import { deviceStore } from '../../store/deviceStore'
import { contentAt, heldAt } from '../../store/held'
import { changingUserSetting, USER_SETTINGS } from '../../store/userSettings'
import { newerVersion } from '../../test/connection'
import { startAgain } from '../../test/tabs'
import { newSheetExercise } from '../sheet'
import { useSheetEditor } from '../useSheetEditor'

const setup = (initial: Exercise = newSheetExercise()) => {
  const onSave = vi.fn()
  const hook = renderHook(() => useSheetEditor(initial, onSave))
  return { ...hook, onSave }
}

describe('useSheetEditor', () => {
  it('undoes and redoes with Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl+Y', async () => {
    const { result } = setup()
    act(() => result.current.dispatch({ type: 'enter', drum: 'snare', chord: false }))
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(result.current.canUndo).toBe(false)
    await userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}')
    expect(result.current.canUndo).toBe(true)
    await userEvent.keyboard('{Meta>}z{/Meta}')
    expect(result.current.canRedo).toBe(true)
    await userEvent.keyboard('{Control>}y{/Control}')
    expect(result.current.canRedo).toBe(false)
  })

  it('ignores other Ctrl keys', async () => {
    const { result } = setup()
    act(() => result.current.dispatch({ type: 'enter', drum: 'snare', chord: false }))
    await userEvent.keyboard('{Control>}a{/Control}')
    expect(result.current.canUndo).toBe(true)
    await userEvent.keyboard('{Control>}z{/Control}')
    await userEvent.keyboard('{Control>}a{/Control}')
    expect(result.current.canRedo).toBe(true)
  })

  it('ignores the undo keys while typing in an input', async () => {
    const { result } = setup()
    act(() => result.current.dispatch({ type: 'enter', drum: 'snare', chord: false }))
    const { getByRole } = render(<input aria-label="Title" />)
    getByRole('textbox').focus()
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(result.current.canUndo).toBe(true)
  })

  it('D8: in a tab that is outdated neither a save nor a save as a copy hands anything over or says that it did, whatever it was asked with', async () => {
    const { result, onSave } = setup()
    act(() => result.current.dispatch({ type: 'enter', drum: 'snare', chord: false }))
    await act(newerVersion)

    act(() => result.current.save())
    act(() => expect(result.current.saveCopy('own-2')).toBe(false))

    expect(onSave).not.toHaveBeenCalled()
    expect(result.current.dirty).toBe(true)
    expect(result.current.state.justSaved).toBe(false)
  })

  it('E7: remembers autofill and voice mode as the user settings, one record in the device store, and the hidden controls on the device (rule E10)', async () => {
    const { result, unmount } = setup()
    act(() => result.current.dispatch({ type: 'autofill', on: false }))
    act(() => result.current.dispatch({ type: 'voices', mode: 'separate' }))
    act(() => result.current.toggleControls())
    unmount()
    expect(contentAt(deviceStore().records(), 'settings', 'user')).toEqual({ autofill: false, voices: 'separate' })
    expect({ ...localStorage }).toEqual({ 'stick-figures.editor.controls': 'hidden' })
    await startAgain()
    const again = setup().result.current
    expect(again.state.autofill).toBe(false)
    expect(again.state.voices).toBe('separate')
    expect(again.controls).toBe(false)
  })

  it('E7: stores no user settings because an editor opens, or while the user changes neither of them', () => {
    const first = setup()
    act(() => first.result.current.dispatch({ type: 'enter', drum: 'snare', chord: false }))
    act(() => first.result.current.toggleControls())
    first.unmount()
    expect(heldAt(deviceStore().records(), USER_SETTINGS)).toBeUndefined()
    // Nor are settings that are there stored again.
    deviceStore().change(changingUserSetting('voices', 'separate', 1))
    const before = heldAt(deviceStore().records(), USER_SETTINGS)
    const second = setup()
    act(() => second.result.current.dispatch({ type: 'enter', drum: 'snare', chord: false }))
    expect(heldAt(deviceStore().records(), USER_SETTINGS)).toBe(before)
  })

  it('E7: stores a setting each time the user changes it, also back to what it was', () => {
    const { result } = setup()
    act(() => result.current.dispatch({ type: 'autofill', on: false }))
    expect(contentAt(deviceStore().records(), 'settings', 'user')).toEqual({ autofill: false, voices: 'single' })
    act(() => result.current.dispatch({ type: 'autofill', on: true }))
    expect(contentAt(deviceStore().records(), 'settings', 'user')).toEqual({ autofill: true, voices: 'single' })
  })

  it('E8: a user setting that changes while an editor is open does not touch that editor, and applies the next time one opens', () => {
    const { result } = setup()
    // As when the account's settings arrive, or another tab changes one.
    act(() => deviceStore().change(changingUserSetting('voices', 'separate', 1)))
    act(() => deviceStore().change(changingUserSetting('autofill', false, 1)))
    expect(result.current.state.voices).toBe('single')
    expect(result.current.state.autofill).toBe(true)
    const next = setup().result.current
    expect(next.state.voices).toBe('separate')
    expect(next.state.autofill).toBe(false)
  })

  it('E7: changes only the setting the user changed: the other one stays as the store has it', () => {
    const { result } = setup()
    act(() => deviceStore().change(changingUserSetting('voices', 'separate', 1)))
    act(() => result.current.dispatch({ type: 'autofill', on: false }))
    expect(contentAt(deviceStore().records(), 'settings', 'user')).toEqual({ autofill: false, voices: 'separate' })
    expect(result.current.state.voices).toBe('single')
  })

  it('starts with autofill on, one voice and the controls shown', () => {
    const { state, controls } = setup().result.current
    expect(state.autofill).toBe(true)
    expect(state.voices).toBe('single')
    expect(controls).toBe(true)
  })

  it('saves the exercise with its sheet source and marks it saved', () => {
    const { result, onSave } = setup()
    act(() => result.current.dispatch({ type: 'enter', drum: 'snare', chord: false }))
    expect(result.current.dirty).toBe(true)
    act(() => result.current.save())
    const [item] = onSave.mock.calls[0]
    expect(item.exercise.measures[0].voices[0][0].notes).toEqual([{ instrument: 'snare' }])
    expect(item.source.editor).toBe('sheet')
    expect(item.source.doc).toBe(result.current.state.ex)
    expect(result.current.dirty).toBe(false)
    expect(result.current.state.justSaved).toBe(true)
  })

  it('Y17: says with each save whether it has unsaved changes, and still marks the exercise saved when it has none', () => {
    const { result, onSave } = setup()
    expect(result.current.state.justSaved).toBe(false)
    act(() => result.current.save())
    expect(result.current.state.justSaved).toBe(true)
    act(() => result.current.dispatch({ type: 'enter', drum: 'snare', chord: false }))
    act(() => result.current.save())
    act(() => result.current.save())
    expect(onSave.mock.calls.map(([, changed]) => changed)).toEqual([false, true, false])
  })

  it('Y17: a copy is a new exercise, so it always has something to save', () => {
    const { result, onSave } = setup()
    act(() => result.current.saveCopy('own-copy'))
    expect(onSave.mock.calls.map(([item, changed]) => [item.exercise.id, changed])).toEqual([['own-copy', true]])
  })

  describe('with a saved version that is not what it opened', () => {
    const mine = { ...newSheetExercise('own-1'), title: 'Mine' }
    const theirs = { ...newSheetExercise('own-1'), title: 'Theirs' }
    const opened = (onTopOf?: { saved: Exercise | null }) => {
      const onSave = vi.fn()
      const hook = renderHook(({ onTopOf }) => useSheetEditor(mine, onSave, false, onTopOf), { initialProps: { onTopOf } })
      return { ...hook, onSave }
    }

    it('W6: has unsaved changes at once, and its Save says so and makes it clean', () => {
      const { result, onSave } = opened({ saved: theirs })
      expect(result.current.dirty).toBe(true)

      act(() => result.current.save())

      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ exercise: expect.objectContaining({ title: 'Mine' }) }), true)
      expect(result.current.dirty).toBe(false)
    })

    it('W9: has unsaved changes at once when nothing is saved, and a copy of it is told apart as a copy', () => {
      const { result, onSave } = opened({ saved: null })
      expect(result.current.dirty).toBe(true)

      act(() => result.current.saveCopy('own-copy'))

      expect(onSave.mock.calls.map(([item]) => item.exercise.title)).toEqual(['Mine (copy)'])
    })

    it('W12: when it is told of another saved version while it is open, what is on the sheet stays and is unsaved changes on top of that version', () => {
      const { result, rerender } = opened()
      act(() => result.current.dispatch({ type: 'enter', drum: 'snare', chord: false }))
      act(() => result.current.save())
      const before = result.current.state
      expect(result.current.dirty).toBe(false)

      rerender({ onTopOf: { saved: theirs } })

      expect(result.current.dirty).toBe(true)
      expect(result.current.state.ex).toBe(before.ex)
      expect(result.current.canUndo).toBe(true)
    })

    it('W12: after its own save it stays clean when it is drawn again, until it is told anew, also of the same version', () => {
      const onTopOf = { saved: theirs }
      const { result, rerender } = opened(onTopOf)
      act(() => result.current.save())

      rerender({ onTopOf })
      expect(result.current.dirty).toBe(false)

      rerender({ onTopOf: { saved: theirs } })
      expect(result.current.dirty).toBe(true)
    })
  })
})
