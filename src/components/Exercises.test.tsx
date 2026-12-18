import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MetronomeProvider, useMetronomeContext } from '../audio/MetronomeContext'
import { defaultExercises } from '../exercise/defaults'
import type { StoredExercise } from '../exercise/store'
import { Exercises } from './Exercises'

// alphaTab does not run in jsdom; the notation itself is not under test here.
vi.mock('./LazyScore', () => ({ LazyScore: () => null }))

const mine: StoredExercise = {
  exercise: { ...defaultExercises[0], id: 'own-1', title: 'My groove', builtIn: undefined },
}

function BeatsProbe() {
  return <output aria-label="beats per bar">{useMetronomeContext().settings.beats}</output>
}

function renderExercises(own: StoredExercise[] = []) {
  const handlers = { onEdit: vi.fn(), onEditCopy: vi.fn(), onDelete: vi.fn() }
  render(
    <MetronomeProvider>
      <Exercises builtIn={defaultExercises} own={own} {...handlers} />
      <BeatsProbe />
    </MetronomeProvider>,
  )
  return handlers
}

const item = (name: string) => screen.getByRole('button', { name })

describe('Exercises', () => {
  it('shows the first built-in exercise to begin with', () => {
    renderExercises()
    expect(item(defaultExercises[0].title).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('heading', { name: defaultExercises[0].title })).toBeTruthy()
  })

  it('shows the exercise that is picked and takes over its time signature', async () => {
    renderExercises()
    await userEvent.click(item('6/8 groove'))
    expect(screen.getByRole('heading', { name: '6/8 groove' })).toBeTruthy()
    expect(item('6/8 groove').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByLabelText('beats per bar').textContent).toBe('6')
  })

  it('says so when there are no own exercises', () => {
    renderExercises()
    expect(screen.getByText(/Nothing yet/)).toBeTruthy()
  })

  it('offers a copy of a built-in exercise, not editing or deleting it', async () => {
    const { onEditCopy } = renderExercises()
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    await userEvent.click(item('Edit a copy'))
    expect(onEditCopy).toHaveBeenCalledWith(defaultExercises[0])
  })

  it('edits and deletes an own exercise', async () => {
    const { onEdit, onDelete } = renderExercises([mine])
    await userEvent.click(item('My groove'))
    await userEvent.click(item('Edit'))
    expect(onEdit).toHaveBeenCalledWith(mine)
    await userEvent.click(item('Delete'))
    expect(onDelete).toHaveBeenCalledWith('own-1')
    expect(screen.queryByRole('button', { name: 'Edit a copy' })).toBeNull()
  })

  it('sets the metronome to the start tempo', async () => {
    renderExercises()
    await userEvent.click(item('Start tempo 70 → goal 120'))
    expect(screen.getByText('70', { exact: false, selector: 'span' }).textContent).toBe('70 BPM')
  })
})
