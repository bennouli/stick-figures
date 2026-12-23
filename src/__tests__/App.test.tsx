import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { Exercise } from '../exercise/model'
import type { StoredExercise } from '../exercise/store'
import { storeOwn } from '../test/routines'
import { startAgain } from '../test/tabs'

// Stand-ins for the alphaTab-based views, which do not run in jsdom.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => ({
  default: ({ initial, onSave, onClose }: { initial: Exercise; onSave: (item: StoredExercise) => void; onClose: () => void }) => (
    <section aria-label="Sheet editor">
      <p>Editing {initial.title}</p>
      <button onClick={() => onSave({ exercise: { ...initial, title: 'My groove' }, source: { editor: 'sheet', doc: initial } })}>Save</button>
      <button onClick={onClose}>Close editor</button>
    </section>
  ),
}))

const tab = (name: string) => screen.getByRole('link', { name })
const current = (name: string) => tab(name).getAttribute('aria-current') === 'page'
const button = (name: string) => screen.getByRole('button', { name })
const heading = (name: string) => screen.findByRole('heading', { name })
const editor = () => screen.findByRole('region', { name: 'Sheet editor' })

/** The app opened at `url`, with the browser's back button, reload and address bar. */
function open(url = '/') {
  const start = (entry: string) => {
    const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [entry] })
    return { router, ...render(<RouterProvider router={router} />) }
  }
  let page = start(url)
  const address = () => page.router.state.location.pathname + page.router.state.location.search
  return {
    address,
    back: () => act(() => page.router.navigate(-1)),
    forward: () => act(() => page.router.navigate(1)),
    reload: async () => {
      const here = address()
      page.unmount()
      await startAgain()
      page = start(here)
    },
  }
}

const grooveOf = (id: string, title: string): StoredExercise => ({
  exercise: { id, title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] },
})

// Metronome settings and own exercises persist in localStorage; start each test fresh.
beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('routes', () => {
  it.each(['/', '/nowhere'])('%s leads to the exercises', (url) => {
    const { address } = open(url)
    expect(address()).toBe('/exercises')
    expect(current('Exercises')).toBe(true)
    expect(button('Edit a copy')).toBeTruthy()
  })

  it('every tab has its own address, and back and forward move between them', async () => {
    const { address, back, forward } = open()
    await userEvent.click(tab('Metronome'))
    expect(address()).toBe('/metronome')
    expect(current('Metronome')).toBe(true)
    expect(current('Exercises')).toBe(false)
    expect(screen.getByRole('slider', { name: 'Tempo' })).toBeTruthy()
    await userEvent.click(tab('Editor'))
    await editor()
    expect(address()).toMatch(/^\/editor\/own-/)
    expect(current('Editor')).toBe(true)
    await back()
    expect(current('Metronome')).toBe(true)
    await back()
    expect(current('Exercises')).toBe(true)
    await forward()
    expect(current('Metronome')).toBe(true)
  })

  it.each([
    ['Impressum', '/impressum', 'Impressum'],
    ['Privacy', '/privacy', 'Datenschutzerklärung'],
  ])('the footer links to the %s page', async (link, path, title) => {
    const { address } = open()
    await userEvent.click(tab(link))
    expect(address()).toBe(path)
    expect(await heading(title)).toBeTruthy()
  })

  it('opens the metronome directly', () => {
    open('/metronome')
    expect(screen.getByRole('slider', { name: 'Tempo' })).toBeTruthy()
  })

  it('the address names the exercise shown, so reload and back return to it', async () => {
    const { address, back, reload } = open()
    await userEvent.click(button('6/8 groove'))
    expect(address()).toBe('/exercises/six-eight')
    await reload()
    expect(await heading('6/8 groove')).toBeTruthy()
    await userEvent.click(button('Edit a copy'))
    await editor()
    await back()
    expect(await heading('6/8 groove')).toBeTruthy()
  })

  it('picking exercises adds no back steps', async () => {
    const { back } = open('/metronome')
    await userEvent.click(tab('Exercises'))
    await userEvent.click(button('Shuffle'))
    await userEvent.click(button('6/8 groove'))
    await back()
    expect(current('Metronome')).toBe(true)
  })

  it('a tab returns to what it last showed', async () => {
    storeOwn(grooveOf('own-1', 'First groove'))
    open('/editor/own-1')
    await screen.findByText('Editing First groove')
    await userEvent.click(tab('Exercises'))
    await userEvent.click(button('Shuffle'))
    await userEvent.click(tab('Metronome'))
    await userEvent.click(tab('Exercises'))
    expect(await heading('Shuffle')).toBeTruthy()
    await userEvent.click(tab('Editor'))
    expect(await screen.findByText('Editing First groove')).toBeTruthy()
  })
})

describe('editor', () => {
  it('opens a new exercise and closes to the exercises; the tab then starts another', async () => {
    storeOwn(grooveOf('own-1', 'First groove'))
    const { address } = open('/editor/own-1')
    await userEvent.click(await screen.findByRole('button', { name: 'Close editor' }))
    expect(address()).toBe('/exercises/own-1')
    await userEvent.click(tab('Editor'))
    expect(await screen.findByText('Editing New exercise')).toBeTruthy()
  })

  it('E1: a new exercise gets an id of the time it was made and six random characters, so two made in the same millisecond differ', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_798_000_000_000)
    const made = new RegExp(`^/editor/own-${(1_798_000_000_000).toString(36)}[0-9a-z]{6}$`)
    const { address } = open('/editor')
    const first = address()
    expect(first).toMatch(made)
    await userEvent.click(await screen.findByRole('button', { name: 'Close editor' }))
    await userEvent.click(tab('Editor'))
    expect(address()).toMatch(made)
    expect(address()).not.toBe(first)
  })

  it('a saved exercise survives a reload of its address', async () => {
    const { reload } = open('/editor')
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    expect(screen.getByText('Editing New exercise')).toBeTruthy()
    await reload()
    expect(await screen.findByText('Editing My groove')).toBeTruthy()
  })

  it('a saved copy reopens as saved, not as a fresh copy', async () => {
    const { reload } = open()
    await userEvent.click(button('Edit a copy'))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await reload()
    expect(await screen.findByText('Editing My groove')).toBeTruthy()
  })

  it('keeps what the editor saves among my exercises, across reloads', async () => {
    const { reload } = open()
    await userEvent.click(tab('Editor'))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close editor' }))
    expect(screen.getByRole('button', { name: 'My groove' })).toBeTruthy()
    await reload()
    expect(screen.getByRole('button', { name: 'My groove' })).toBeTruthy()
  })

  it('edits a copy of a built-in exercise', async () => {
    open()
    await userEvent.click(screen.getByRole('button', { name: 'Edit a copy' }))
    expect(await screen.findByText('Editing Rock beat – eighths (copy)')).toBeTruthy()
  })

  it('opens an exercise the old grid editor saved in the sheet editor', async () => {
    storeOwn({ ...grooveOf('own-grid', 'Grid groove'), source: { editor: 'grid', doc: { rows: [] } } })
    open()
    await userEvent.click(screen.getByRole('button', { name: 'Grid groove' }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(await screen.findByText('Editing Grid groove')).toBeTruthy()
  })
})
