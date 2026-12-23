import { act, render, renderHook } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Exercise } from '../../exercise/model'
import { newSheetExercise } from '../sheet'
import { useSheetEditor } from '../useSheetEditor'

beforeEach(() => localStorage.clear())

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

  it('remembers autofill, voice mode and hidden controls', () => {
    const { result, unmount } = setup()
    act(() => result.current.dispatch({ type: 'autofill', on: false }))
    act(() => result.current.dispatch({ type: 'voices', mode: 'separate' }))
    act(() => result.current.toggleControls())
    unmount()
    expect(localStorage.getItem('stick-figures.editor.autofill')).toBe('false')
    expect(localStorage.getItem('stick-figures.editor.voices')).toBe('separate')
    expect(localStorage.getItem('stick-figures.editor.controls')).toBe('hidden')
    const again = setup().result.current
    expect(again.state.autofill).toBe(false)
    expect(again.state.voices).toBe('separate')
    expect(again.controls).toBe(false)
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
})
