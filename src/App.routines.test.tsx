import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { Routine } from './routines/model'

// The Routines tab inside the app, with its addresses, the tabs and the browser's storage.
// Only the alphaTab views, which do not run in jsdom, are stubbed.
vi.mock('./components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('./editor/SheetEditor', () => ({ default: () => null }))

const KEY = 'stick-figures.routines'
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? '[]') as Routine[]
const store = (...routines: Routine[]) => localStorage.setItem(KEY, JSON.stringify(routines))
const routine = (id: string, name: string): Routine => ({ id, name, items: [] })

beforeEach(() => localStorage.clear())

const tap = async (name: string | RegExp, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))
const tiles = () => within(screen.getByRole('list', { name: 'Routines' })).getAllByRole('listitem')
const nameField = () => screen.findByRole('textbox', { name: 'Routine name' })
const question = () => screen.queryByRole('alertdialog')

/** The app opened at `url`, with the browser's back button and reload. */
function open(url: string) {
  const start = (entry: string) => {
    const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [entry] })
    return { router, ...render(<RouterProvider router={router} />) }
  }
  let page = start(url)
  const path = () => page.router.state.location.pathname
  return {
    path,
    back: () => act(() => page.router.navigate(-1)),
    reload: () => {
      const here = path()
      page.unmount()
      page = start(here)
    },
  }
}

describe('the Routines tab', () => {
  it('is the second tab', () => {
    open('/metronome')
    const tabs = within(screen.getByRole('navigation')).getAllByRole('link')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Exercises', 'Routines', 'Metronome', 'Editor'])
  })

  it('opens the catalog, which with no routines shows only the dashed tile', async () => {
    const { path } = open('/')
    await tap('Routines', 'link')
    expect(path()).toBe('/routines')
    expect(screen.getByRole('link', { name: 'Routines' }).getAttribute('aria-current')).toBe('page')
    expect(tiles().map((tile) => tile.textContent)).toEqual(['New routine'])
  })

  it('shows one tile per routine with its name and its number of exercises, and the dashed tile last', () => {
    const item = (id: string) => ({ id, exerciseId: 'paradiddle', tempo: 60 })
    store(routine('r1', 'Warm-up'), { ...routine('r2', 'Fills to learn'), items: [item('i1')] }, { ...routine('r3', 'Long session'), items: [item('i2'), item('i3')] })
    open('/routines')
    expect(tiles()).toHaveLength(4)
    expect(screen.getByRole('link', { name: /^Warm-up\s*0 exercises$/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: /^Fills to learn\s*1 exercise$/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: /^Long session\s*2 exercises$/ })).toBeTruthy()
    expect(within(tiles()[3]).getByRole('button', { name: 'New routine' })).toBeTruthy()
  })

  it('a tile opens the routine\'s read view: its sheet, a way back to the catalog and Edit', async () => {
    store(routine('r1', 'Warm-up'))
    const { path } = open('/routines')
    await tap(/Warm-up/, 'link')
    expect(path()).toBe('/routines/r1')
    expect(screen.getByRole('heading', { name: 'Warm-up' })).toBeTruthy()
    expect(screen.getByText('Empty routine')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy()
    await tap('Back to Routines', 'link')
    expect(path()).toBe('/routines')
  })

  it.each(['/routines/nowhere', '/routines/nowhere/edit', '/routines/r1/nowhere'])('%s is no address and leads to the catalog', (url) => {
    store(routine('r1', 'Warm-up'))
    const { path } = open(url)
    expect(path()).toBe('/routines')
  })
})

/** Taps the dashed tile and gives the new routine's id, as its address names it. */
async function startNew(path: () => string) {
  await tap('New routine')
  await nameField()
  return path().split('/')[2]
}

describe('a new routine', () => {
  it('opens in edit state from the dashed tile, and nothing is stored until Save', async () => {
    const { path } = open('/routines')
    const id = await startNew(path)
    expect(path()).toBe(`/routines/${id}/edit`)
    expect(((await nameField()) as HTMLInputElement).value).toBe('New routine')
    expect(stored()).toEqual([])
  })

  it('Save on an unchanged one stores an empty routine called "New routine" and shows its read view', async () => {
    const { path } = open('/routines')
    const id = await startNew(path)
    await tap('Save')
    expect(path()).toBe(`/routines/${id}`)
    expect(screen.getByRole('heading', { name: 'New routine' })).toBeTruthy()
    expect(stored()).toEqual([{ id, name: 'New routine', items: [] }])
    expect(question()).toBeNull()
  })

  it('Cancel on an unchanged one leaves at once and nothing remains in the catalog', async () => {
    const { path } = open('/routines')
    await startNew(path)
    await tap('Cancel')
    expect(path()).toBe('/routines')
    expect(question()).toBeNull()
    expect(tiles()).toHaveLength(1)
    expect(stored()).toEqual([])
  })

  it('is stored under the name it was given', async () => {
    const { path } = open('/routines')
    const id = await startNew(path)
    await userEvent.clear(await nameField())
    await userEvent.type(await nameField(), 'Warm-up')
    expect(screen.getByRole('heading', { name: 'Warm-up' })).toBeTruthy()
    expect(stored()).toEqual([])
    await tap('Save')
    expect(question()).toBeNull()
    expect(path()).toBe(`/routines/${id}`)
    expect(stored()).toEqual([{ id, name: 'Warm-up', items: [] }])
    await tap('Back to Routines', 'link')
    expect(screen.getByRole('link', { name: /^Warm-up\s*0 exercises$/ })).toBeTruthy()
  })

  it('Discard on a changed one leaves nothing in the catalog', async () => {
    const { path } = open('/routines')
    await startNew(path)
    await userEvent.type(await nameField(), ' for Tuesday')
    await tap('Cancel')
    await tap('Discard')
    expect(path()).toBe('/routines')
    expect(tiles()).toHaveLength(1)
    expect(stored()).toEqual([])
  })

  it('a reload of one that was never saved leads to the catalog', async () => {
    const { path, reload } = open('/routines')
    await startNew(path)
    reload()
    expect(path()).toBe('/routines')
    expect(tiles()).toHaveLength(1)
  })
})

const rename = async (name: string) => {
  await userEvent.clear(await nameField())
  await userEvent.type(await nameField(), name)
}

describe('edit state', () => {
  beforeEach(() => store(routine('r1', 'Warm-up'), routine('r2', 'Fills to learn')))

  it('Edit opens the routine under its own address, with its name in a text field', async () => {
    const { path } = open('/routines/r1')
    await tap('Edit')
    expect(path()).toBe('/routines/r1/edit')
    expect(((await nameField()) as HTMLInputElement).value).toBe('Warm-up')
  })

  it('stores nothing before Save; Save stores the routine in its place and returns to its read view', async () => {
    const { path } = open('/routines/r1/edit')
    await rename('Warm-up, slow')
    expect(stored()).toEqual([routine('r1', 'Warm-up'), routine('r2', 'Fills to learn')])
    await tap('Save')
    expect(question()).toBeNull()
    expect(path()).toBe('/routines/r1')
    expect(screen.getByRole('heading', { name: 'Warm-up, slow' })).toBeTruthy()
    expect(stored()).toEqual([routine('r1', 'Warm-up, slow'), routine('r2', 'Fills to learn')])
  })

  it('Cancel with nothing changed just leaves to the read view', async () => {
    const { path } = open('/routines/r1/edit')
    await tap('Cancel')
    expect(question()).toBeNull()
    expect(path()).toBe('/routines/r1')
  })

  it('Cancel with unsaved changes asks; Keep editing stays, Discard restores the routine as it was', async () => {
    const { path } = open('/routines/r1/edit')
    await rename('Something else')
    await tap('Cancel')
    const asked = await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    expect(within(asked).getByText('The routine goes back to how it was before you tapped Edit.')).toBeTruthy()
    await tap('Keep editing')
    expect(question()).toBeNull()
    expect(path()).toBe('/routines/r1/edit')
    expect(((await nameField()) as HTMLInputElement).value).toBe('Something else')
    await tap('Cancel')
    await tap('Discard')
    expect(path()).toBe('/routines/r1')
    expect(screen.getByRole('heading', { name: 'Warm-up' })).toBeTruthy()
    expect(stored()).toEqual([routine('r1', 'Warm-up'), routine('r2', 'Fills to learn')])
  })

  it('a name changed and put back is no unsaved change', async () => {
    const { path } = open('/routines/r1/edit')
    await rename('Something else')
    await rename('Warm-up')
    await tap('Cancel')
    expect(question()).toBeNull()
    expect(path()).toBe('/routines/r1')
  })

  it('a tab tap with unsaved changes asks the same question, and with none just leaves', async () => {
    const { path } = open('/routines/r1/edit')
    await tap('Metronome', 'link')
    expect(path()).toBe('/metronome')
    await tap('Routines', 'link')
    expect(path()).toBe('/routines/r1/edit')
    await rename('Something else')
    await tap('Metronome', 'link')
    await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    await tap('Keep editing')
    expect(path()).toBe('/routines/r1/edit')
    await tap('Metronome', 'link')
    await tap('Discard')
    expect(path()).toBe('/metronome')
    expect(stored()[0]).toEqual(routine('r1', 'Warm-up'))
  })

  it("the browser's back button with unsaved changes asks the same question, and with none just leaves", async () => {
    const { path, back } = open('/routines/r1')
    await tap('Edit')
    await back()
    expect(path()).toBe('/routines/r1')
    await tap('Edit')
    await rename('Something else')
    await back()
    await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    expect(path()).toBe('/routines/r1/edit')
    await tap('Discard')
    expect(path()).toBe('/routines/r1')
    expect(screen.getByRole('heading', { name: 'Warm-up' })).toBeTruthy()
  })

  it("a reload or closing the tab gets the browser's own warning only with unsaved changes", async () => {
    const leaveWarned = () => {
      const leave = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(leave)
      return leave.defaultPrevented
    }
    open('/routines/r1/edit')
    await nameField()
    expect(leaveWarned()).toBe(false)
    await rename('Something else')
    expect(leaveWarned()).toBe(true)
  })

  it('after a reload with unsaved changes the routine reopens as it was stored', async () => {
    const { reload } = open('/routines/r1/edit')
    await rename('Something else')
    reload()
    expect(((await nameField()) as HTMLInputElement).value).toBe('Warm-up')
  })
})

describe('Delete routine', () => {
  const asked = (name: string) => screen.findByRole('alertdialog', { name })

  it('asks first and says that the exercises themselves stay; Cancel keeps the routine', async () => {
    store(routine('r1', 'Warm-up'))
    const { path } = open('/routines/r1/edit')
    await tap('Delete routine')
    expect(within(await asked('Delete "Warm-up"?')).getByText(/The exercises themselves stay\./)).toBeTruthy()
    await tap('Cancel')
    expect(question()).toBeNull()
    expect(path()).toBe('/routines/r1/edit')
    expect(stored()).toEqual([routine('r1', 'Warm-up')])
  })

  it('names how many exercises go with the routine', async () => {
    const item = (id: string) => ({ id, exerciseId: 'paradiddle', tempo: 60 })
    store({ ...routine('r1', 'Warm-up'), items: [item('i1'), item('i2')] })
    open('/routines/r1/edit')
    await tap('Delete routine')
    expect(within(await asked('Delete "Warm-up"?')).getByText('The routine and its 2 exercises go. The exercises themselves stay.')).toBeTruthy()
  })

  it('removes the routine and returns to the catalog, without asking about unsaved changes', async () => {
    store(routine('r1', 'Warm-up'), routine('r2', 'Fills to learn'))
    const { path } = open('/routines/r1/edit')
    await rename('Something else')
    await tap('Delete routine')
    await userEvent.click(within(await asked('Delete "Something else"?')).getByRole('button', { name: 'Delete routine' }))
    expect(path()).toBe('/routines')
    expect(question()).toBeNull()
    expect(tiles()).toHaveLength(2)
    expect(stored()).toEqual([routine('r2', 'Fills to learn')])
  })

  it('on a routine that was never saved leaves nothing in the catalog', async () => {
    const { path } = open('/routines')
    await startNew(path)
    await tap('Delete routine')
    await userEvent.click(within(await asked('Delete "New routine"?')).getByRole('button', { name: 'Delete routine' }))
    expect(path()).toBe('/routines')
    expect(tiles()).toHaveLength(1)
    expect(stored()).toEqual([])
  })
})

describe('storage', () => {
  it('routines survive a reload', async () => {
    const { path, reload } = open('/routines')
    await startNew(path)
    await rename('Warm-up')
    await tap('Save')
    reload()
    expect(await screen.findByRole('heading', { name: 'Warm-up' })).toBeTruthy()
  })

  it('a change made in another tab shows up without a reload', () => {
    store(routine('r1', 'Warm-up'))
    open('/routines')
    expect(tiles()).toHaveLength(2)
    // The other tab writes; this one only hears of it.
    const written = JSON.stringify([routine('r1', 'Warm-up, slow'), routine('r2', 'Fills to learn')])
    localStorage.setItem(KEY, written)
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: written })))
    expect(screen.getByRole('link', { name: /^Warm-up, slow\s*0 exercises$/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: /^Fills to learn\s*0 exercises$/ })).toBeTruthy()
  })

  it('a routine deleted in another tab is no address any more', () => {
    store(routine('r1', 'Warm-up'))
    const { path } = open('/routines/r1')
    localStorage.setItem(KEY, '[]')
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: '[]' })))
    expect(path()).toBe('/routines')
  })

  it('exercises and routines are kept under separate keys', async () => {
    const { path } = open('/routines')
    await startNew(path)
    await tap('Save')
    expect(JSON.parse(localStorage.getItem('stick-figures.exercises') ?? 'null')).toEqual([])
    expect(stored()).toHaveLength(1)
  })

  it.each(['{', 'null', '"routines"'])('stored text that is no list of routines (%s) counts as no routines', (text) => {
    localStorage.setItem(KEY, text)
    open('/routines')
    expect(tiles()).toHaveLength(1)
  })
})
