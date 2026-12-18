import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { Exercise } from './exercise/model'
import type { StoredExercise } from './exercise/store'

// Stand-ins for the alphaTab-based views, which do not run in jsdom.
vi.mock('./components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('./editor/SheetEditor', () => ({
  default: ({ initial, onSave, onClose }: { initial: Exercise; onSave: (item: StoredExercise) => void; onClose: () => void }) => (
    <section aria-label="Sheet editor">
      <p>Editing {initial.title}</p>
      <button onClick={() => onSave({ exercise: { ...initial, title: 'My groove' }, source: { editor: 'sheet', doc: initial } })}>Save</button>
      <button onClick={onClose}>Close editor</button>
    </section>
  ),
}))

const tab = (name: string) => screen.getByRole('button', { name })

// Metronome settings and own exercises persist in localStorage; start each test fresh.
beforeEach(() => localStorage.clear())

describe('App', () => {
  it('starts on the exercises', () => {
    render(<App />)
    expect(tab('Exercises').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Edit a copy' })).toBeTruthy()
  })

  it('switches to the metronome', async () => {
    render(<App />)
    await userEvent.click(tab('Metronome'))
    expect(tab('Metronome').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('slider', { name: 'Tempo' })).toBeTruthy()
  })

  it('opens a new exercise in the editor and closes back to the exercises', async () => {
    render(<App />)
    await userEvent.click(tab('Editor'))
    expect(await screen.findByRole('region', { name: 'Sheet editor' })).toBeTruthy()
    expect(tab('Editor').getAttribute('aria-pressed')).toBe('true')
    expect(tab('Exercises').getAttribute('aria-pressed')).toBe('false')
    await userEvent.click(screen.getByRole('button', { name: 'Close editor' }))
    expect(tab('Exercises').getAttribute('aria-pressed')).toBe('true')
  })

  it('keeps what the editor saves among my exercises, across reloads', async () => {
    const { unmount } = render(<App />)
    await userEvent.click(tab('Editor'))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close editor' }))
    expect(screen.getByRole('button', { name: 'My groove' })).toBeTruthy()
    unmount()
    render(<App />)
    expect(screen.getByRole('button', { name: 'My groove' })).toBeTruthy()
  })

  it('edits a copy of a built-in exercise', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit a copy' }))
    expect(await screen.findByText('Editing Rock beat – eighths (copy)')).toBeTruthy()
  })

  it('opens an exercise the old grid editor saved in the sheet editor', async () => {
    const saved: StoredExercise = {
      exercise: { id: 'own-grid', title: 'Grid groove', tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] },
      source: { editor: 'grid', doc: { rows: [] } },
    }
    localStorage.setItem('stick-figures.exercises', JSON.stringify([saved]))
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'Grid groove' }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(await screen.findByText('Editing Grid groove')).toBeTruthy()
  })
})
