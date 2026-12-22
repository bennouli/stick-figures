import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { Exercise } from './exercise/model'
import type { Routine, RoutineItem } from './routines/model'

// The routine sheet and the exercise picker inside the app. alphaTab does not run in jsdom, so the
// notation is stubbed by a line that says what was asked for: which exercise, at which tempo mark.
vi.mock('./components/LazyScore', () => ({
  LazyScore: ({ exercise }: { exercise: Exercise }) => <span>{`[notation: ${exercise.title} at ${exercise.tempo.start}]`}</span>,
}))
vi.mock('./editor/SheetEditor', () => ({ default: () => null }))

const ROUTINES = 'stick-figures.routines'
const EXERCISES = 'stick-figures.exercises'
const stored = () => JSON.parse(localStorage.getItem(ROUTINES) ?? '[]') as Routine[]
const store = (...routines: Routine[]) => localStorage.setItem(ROUTINES, JSON.stringify(routines))
const routine = (id: string, name: string, ...items: RoutineItem[]): Routine => ({ id, name, items })
const own = (id: string, title: string, start = 80) => ({
  exercise: { id, title, tempo: { start }, timeSignature: { beats: 4, unit: 4 }, measures: [] } satisfies Exercise,
})
const storeOwn = (...items: ReturnType<typeof own>[]) => localStorage.setItem(EXERCISES, JSON.stringify(items))

beforeEach(() => localStorage.clear())

function open(url: string) {
  const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [url] })
  render(<RouterProvider router={router} />)
  return { path: () => router.state.location.pathname }
}

const tap = async (name: string | RegExp, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))
/** The rows of the routine sheet on screen, as their text. */
const sheetRows = () =>
  within(screen.getByRole('article'))
    .queryAllByRole('listitem')
    .map((row) => row.textContent)

describe('the routine sheet', () => {
  it('shows the name, then each item in order: its number and exercise name, its note, then its notation at the item tempo', () => {
    store(
      routine(
        'r1',
        'Warm-up',
        { id: 'i1', exerciseId: 'paradiddle', tempo: 66, note: 'Slow and even.' },
        { id: 'i2', exerciseId: 'rock-8ths', tempo: 80 },
        { id: 'i3', exerciseId: 'paradiddle', tempo: 100 },
      ),
    )
    open('/routines/r1')
    const sheet = screen.getByRole('article')
    expect(within(sheet).getByRole('heading', { name: 'Warm-up' })).toBeTruthy()
    expect(sheetRows()).toEqual([
      '1. Single paradiddleSlow and even.[notation: Single paradiddle at 66]',
      '2. Rock beat – eighths[notation: Rock beat – eighths at 80]',
      '3. Single paradiddle[notation: Single paradiddle at 100]',
    ])
    expect(within(sheet).queryByText('Empty routine')).toBeNull()
  })

  it("a catalog tile shows the top of the routine's sheet as a picture, named by the texts beside it", () => {
    store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }))
    open('/routines')
    const tile = screen.getByRole('link', { name: /^Warm-up\s*1 exercise$/ })
    expect(tile.textContent).toContain('1. Single paradiddle[notation: Single paradiddle at 66]')
  })
})

/** The list of items beside the preview in edit state, as its rows' titles. */
const itemList = () => screen.getByRole('list', { name: 'Exercises in this routine' })
const itemRows = () =>
  within(itemList())
    .queryAllByRole('listitem')
    .map((row) => document.getElementById(row.getAttribute('aria-labelledby') ?? '')?.textContent)

describe('edit state', () => {
  it('lists the items beside the preview as "{n}. {exercise name}"', () => {
    store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66, note: 'Slow and even.' }, { id: 'i2', exerciseId: 'rock-8ths', tempo: 80 }))
    open('/routines/r1/edit')
    expect(itemRows()).toEqual(['1. Single paradiddle', '2. Rock beat – eighths'])
    expect(sheetRows()).toHaveLength(2)
    expect(screen.queryByText('This routine is empty.')).toBeNull()
  })

  it('says that an empty routine is empty, with Add exercises under it', () => {
    store(routine('r1', 'Warm-up'))
    open('/routines/r1/edit')
    expect(screen.getByText('This routine is empty.')).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Exercises in this routine' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Add exercises' })).toBeTruthy()
  })
})

/** The picker's dialog, and the exercises it offers under a heading, in the order they are laid out. */
const picker = (name = 'Add to Warm-up') => screen.findByRole('dialog', { name })
const offered = async (heading: string) =>
  within(within(await picker()).getByRole('region', { name: heading }))
    .queryAllByRole('button')
    .map((tile) => tile.textContent)

describe('the exercise picker', () => {
  beforeEach(() => store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'shuffle', tempo: 90 })))

  it('opens from Add exercises and offers every exercise by its notation, under Built-in and Mine', async () => {
    storeOwn(own('own-1', 'My fill', 92), own('own-2', 'My groove', 104))
    open('/routines/r1/edit')
    await tap('Add exercises')
    expect(await offered('Built-in')).toEqual([
      '[notation: Rock beat – eighths at 70]Rock beat – eighthsTap to add',
      '[notation: Ghost note groove at 60]Ghost note grooveTap to add',
      '[notation: Shuffle at 70]ShuffleTap to add',
      '[notation: 6/8 groove at 60]6/8 grooveTap to add',
      '[notation: Single paradiddle at 60]Single paradiddleTap to add',
      '[notation: Flam accent at 50]Flam accentTap to add',
      '[notation: Single drag tap & buzz at 50]Single drag tap & buzzTap to add',
      '[notation: Groove + sixteenth-triplet fill at 60]Groove + sixteenth-triplet fillTap to add',
    ])
    expect(await offered('Mine')).toEqual(['[notation: My fill at 92]My fillTap to add', '[notation: My groove at 104]My grooveTap to add'])
  })

  it('says "Nothing yet." under Mine while the user has no exercises', async () => {
    open('/routines/r1/edit')
    await tap('Add exercises')
    expect(await offered('Mine')).toEqual([])
    expect(within(await picker()).getByText('Nothing yet.')).toBeTruthy()
  })

  it('a tap adds the exercise as a new item at the end, with its start tempo; Done closes the dialog', async () => {
    open('/routines/r1/edit')
    await tap('Add exercises')
    await tap(/^Single paradiddle/)
    expect(within(await picker()).getByRole('button', { name: /^Single paradiddle\s*Added ×1$/ })).toBeTruthy()
    await tap('Done')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(itemRows()).toEqual(['1. Shuffle', '2. Single paradiddle'])
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 90]', '2. Single paradiddle[notation: Single paradiddle at 60]'])
  })

  it('a second tap adds the exercise again, as an item of its own', async () => {
    const { path } = open('/routines/r1/edit')
    await tap('Add exercises')
    await tap(/^Flam accent/)
    await tap(/^Flam accent/)
    expect(within(await picker()).getByRole('button', { name: /^Flam accent\s*Added ×2$/ })).toBeTruthy()
    await tap('Done')
    expect(itemRows()).toEqual(['1. Shuffle', '2. Flam accent', '3. Flam accent'])
    await tap('Save')
    expect(path()).toBe('/routines/r1')
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 90]', '2. Flam accent[notation: Flam accent at 50]', '3. Flam accent[notation: Flam accent at 50]'])
    const [first, second, third] = stored()[0].items
    expect(first).toEqual({ id: 'i1', exerciseId: 'shuffle', tempo: 90 })
    expect(second).toEqual({ id: expect.any(String), exerciseId: 'flam-accent', tempo: 50 })
    expect(third).toEqual({ id: expect.any(String), exerciseId: 'flam-accent', tempo: 50 })
    expect(new Set([first.id, second.id, third.id]).size).toBe(3)
  })

  it("adds one of the user's own exercises with its start tempo", async () => {
    storeOwn(own('own-1', 'My fill', 92))
    open('/routines/r1/edit')
    await tap('Add exercises')
    await tap(/^My fill/)
    await tap('Done')
    await tap('Save')
    expect(stored()[0].items[1]).toEqual({ id: expect.any(String), exerciseId: 'own-1', tempo: 92 })
  })

  it('counts only the taps of this visit', async () => {
    open('/routines/r1/edit')
    await tap('Add exercises')
    await tap(/^Shuffle/)
    await tap('Done')
    await tap('Add exercises')
    expect(within(await picker()).getByRole('button', { name: /^Shuffle\s*Tap to add$/ })).toBeTruthy()
  })

  it('stores nothing before Save, and Discard removes what was added', async () => {
    const before = stored()
    const { path } = open('/routines/r1/edit')
    await tap('Add exercises')
    await tap(/^Single paradiddle/)
    await tap('Done')
    expect(stored()).toEqual(before)
    await tap('Cancel')
    await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    await tap('Discard')
    expect(path()).toBe('/routines/r1')
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 90]'])
    expect(stored()).toEqual(before)
  })

  it('is named after the routine as it is being edited, and adds to a new routine too', async () => {
    const { path } = open('/routines')
    await tap('New routine')
    await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ' for Tuesday')
    await tap('Add exercises')
    await picker('Add to New routine for Tuesday')
    await tap(/^Rock beat – eighths/)
    await tap('Done')
    await tap('Save')
    const id = path().split('/')[2]
    expect(stored().slice(1)).toEqual([{ id, name: 'New routine for Tuesday', items: [{ id: expect.any(String), exerciseId: 'rock-8ths', tempo: 70 }] }])
    await tap('Back to Routines', 'link')
    expect(screen.getByRole('link', { name: /^New routine for Tuesday\s*1 exercise$/ }).textContent).toContain('[notation: Rock beat – eighths at 70]')
  })

  it('is named "Add to routine" while the routine has no name', async () => {
    store(routine('r1', ''))
    open('/routines/r1/edit')
    await tap('Add exercises')
    expect(await picker('Add to routine')).toBeTruthy()
  })
})

describe('an exercise that routines use', () => {
  it('shows as it is now in every routine that uses it, also after it was edited', async () => {
    storeOwn(own('own-1', 'My fill', 92))
    store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'own-1', tempo: 66 }), routine('r2', 'Fills to learn', { id: 'i2', exerciseId: 'own-1', tempo: 120 }))
    open('/routines')
    const tile = (name: RegExp) => screen.getByRole('link', { name }).textContent
    expect(tile(/^Warm-up/)).toContain('1. My fill[notation: My fill at 66]')
    // The exercise is edited and saved; here, in another tab.
    const edited = JSON.stringify([own('own-1', 'My fill, with flams', 100)])
    localStorage.setItem(EXERCISES, edited)
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: EXERCISES, newValue: edited })))
    expect(tile(/^Warm-up/)).toContain('1. My fill, with flams[notation: My fill, with flams at 66]')
    expect(tile(/^Fills to learn/)).toContain('1. My fill, with flams[notation: My fill, with flams at 120]')
    await tap(/^Warm-up/, 'link')
    expect(sheetRows()).toEqual(['1. My fill, with flams[notation: My fill, with flams at 66]'])
  })

  it('an item whose exercise cannot be found is not drawn, and the rest is numbered without it', () => {
    store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'gone', tempo: 66 }, { id: 'i2', exerciseId: 'shuffle', tempo: 90 }))
    open('/routines/r1/edit')
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 90]'])
    expect(itemRows()).toEqual(['1. Shuffle'])
  })
})

