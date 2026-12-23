import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { StoredExercise } from '../exercise/store'

// The app with the real editor and its guard; only the alphaTab views, which do not run in jsdom, are stubbed.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetSurface', () => ({ SheetSurface: () => null }))

const KEY = 'stick-figures.exercises'
const own = () => JSON.parse(localStorage.getItem(KEY) ?? '[]') as StoredExercise[]

beforeEach(() => localStorage.clear())

const tap = async (name: string, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))
const heading = (name: string) => screen.findByRole('heading', { name })

function open(url: string) {
  const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [url] })
  render(<RouterProvider router={router} />)
  return { path: () => router.state.location.pathname, back: () => act(() => router.navigate(-1)) }
}

describe('leaving the editor', () => {
  it('a cancelled close keeps the exercise on the Editor tab', async () => {
    const { path } = open('/editor/own-1')
    await tap('Kick')
    await tap('Close editor')
    await tap('Cancel')
    await tap('Editor', 'link')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await tap('Save')
    await tap('Metronome', 'link')
    await tap('Editor', 'link')
    expect(path()).toBe('/editor/own-1')
  })

  it('after a close, the Editor tab starts a new exercise; going back later does not forget that one', async () => {
    const { path, back } = open('/editor/own-1')
    await tap('Close editor')
    await tap('Editor', 'link')
    const fresh = path()
    expect(fresh).not.toBe('/editor/own-1')
    await back()
    await tap('Editor', 'link')
    expect(path()).toBe(fresh)
  })

  it('closing an unsaved copy returns to the exercise it was copied from', async () => {
    const { path } = open('/exercises/shuffle')
    await tap('Edit a copy')
    await tap('Close editor')
    expect(await heading('Shuffle')).toBeTruthy()
    expect(path()).toBe('/exercises/shuffle')
  })

  it('closing an unsaved new exercise returns to the plain list', async () => {
    const { path } = open('/editor')
    await tap('Close editor')
    expect(path()).toBe('/exercises')
  })

  it('closing a saved exercise shows it, with its beats on the metronome', async () => {
    const { path } = open('/editor/own-1')
    await tap('Exercise settings')
    await tap('Fewer beats')
    await tap('Done')
    await tap('Save')
    await tap('Close editor')
    expect(path()).toBe('/exercises/own-1')
    await tap('Metronome', 'link')
    expect(within(screen.getByRole('group', { name: 'Beats per bar' })).getByText('3')).toBeTruthy()
  })
})

it('the address of a built-in exercise edits a copy of it', async () => {
  const { path } = open('/editor/shuffle')
  await tap('Save')
  expect(path()).toMatch(/^\/editor\/own-/)
  expect(own().map((o) => [o.exercise.title, o.exercise.id === 'shuffle'])).toEqual([['Shuffle (copy)', false]])
})
