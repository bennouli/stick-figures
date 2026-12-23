import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type ComponentProps, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MetronomeProvider, useMetronomeContext } from '../../audio/MetronomeContext'
import { defaultExercises } from '../../exercise/defaults'
import type { StoredExercise } from '../../exercise/store'
import { Exercises } from '../Exercises'

// alphaTab does not run in jsdom; the notation itself is not under test here.
vi.mock('../LazyScore', () => ({ LazyScore: () => null }))

const mine: StoredExercise = {
  exercise: { ...defaultExercises[0], id: 'own-1', title: 'My groove', builtIn: undefined },
}

function BeatsProbe() {
  return <output aria-label="beats per bar">{useMetronomeContext().settings.beats}</output>
}

/** Keeps the picked exercise, as the address does in the app. */
function Page(props: Omit<ComponentProps<typeof Exercises>, 'selectedId' | 'onSelect'>) {
  const [selectedId, setSelectedId] = useState<string>()
  return <Exercises {...props} selectedId={selectedId} onSelect={setSelectedId} />
}

function renderExercises(own: StoredExercise[] = [], builtIn = defaultExercises) {
  const handlers = { onEdit: vi.fn(), onEditCopy: vi.fn(), onDelete: vi.fn() }
  const ui = (own: StoredExercise[]) => (
    <MetronomeProvider>
      <Page builtIn={builtIn} own={own} {...handlers} />
      <BeatsProbe />
    </MetronomeProvider>
  )
  const { rerender } = render(ui(own))
  return { ...handlers, setOwn: (next: StoredExercise[]) => rerender(ui(next)) }
}

const item = (name: string) => screen.getByRole('button', { name })

// Metronome settings and own exercises persist in localStorage; start each test fresh.
beforeEach(() => localStorage.clear())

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

  it('falls back to the first exercise once the shown one is gone', async () => {
    const { setOwn } = renderExercises([mine])
    await userEvent.click(item('My groove'))
    setOwn([])
    expect(screen.getByRole('heading', { name: defaultExercises[0].title })).toBeTruthy()
    expect(item(defaultExercises[0].title).getAttribute('aria-pressed')).toBe('true')
  })

  it('shows only the empty hint when there are no exercises at all', () => {
    renderExercises([], [])
    expect(screen.getByText(/Nothing yet/)).toBeTruthy()
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('sets the metronome to the start tempo', async () => {
    renderExercises()
    await userEvent.click(item('Start tempo 70 → goal 120'))
    expect(screen.getByText('70', { exact: false, selector: 'span' }).textContent).toBe('70 BPM')
  })
})
