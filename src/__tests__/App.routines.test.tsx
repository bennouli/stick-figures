import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { heading, open, tap } from '../test/app'
import { elsewhere, own, routine, store, stored, storeOwn, whenStored } from '../test/routines'
import { inIndexedDB, startAgain, storeAsItIs } from '../test/tabs'

// The Routines tab inside the app, with its addresses, the tabs and the browser's storage.
// Only the alphaTab views, which do not run in jsdom, are stubbed.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

beforeEach(() => localStorage.clear())

const tiles = () => within(screen.getByRole('list', { name: 'Routines' })).getAllByRole('listitem')
const nameField = () => screen.findByRole('textbox', { name: 'Routine name' })
const question = () => screen.queryByRole('alertdialog')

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

  it("the browser's back button leaves it for the catalog it was started from", async () => {
    const { path, goTo, back } = open('/metronome')
    await goTo('/routines')
    await startNew(path)
    await back()
    expect(path()).toBe('/routines')
  })

  it('a reload of one that was never saved leads to the catalog', async () => {
    const { path, reload } = open('/routines')
    await startNew(path)
    await reload()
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
    // Waited for, unlike after Cancel: a step back that was held is taken again only after the tap, so
    // the address is the read view's before the read view is drawn. On a busy machine the tap can be done first.
    expect(await heading('Warm-up')).toBeTruthy()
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
    await reload()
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
    await reload()
    expect(await screen.findByRole('heading', { name: 'Warm-up' })).toBeTruthy()
  })

  it('D4: a change made in another tab shows up without a reload', async () => {
    store(routine('r1', 'Warm-up'))
    open('/routines')
    expect(tiles()).toHaveLength(2)
    await elsewhere(() => store(routine('r1', 'Warm-up, slow'), routine('r2', 'Fills to learn')))
    expect(screen.getByRole('link', { name: /^Warm-up, slow\s*0 exercises$/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: /^Fills to learn\s*0 exercises$/ })).toBeTruthy()
  })

  it('D4: a routine deleted in another tab is no address any more', async () => {
    store(routine('r1', 'Warm-up'))
    const { path } = open('/routines/r1')
    await elsewhere(() => store())
    expect(path()).toBe('/routines')
  })

  // Before the device store this pinned the two keys of localStorage. Rule D1 takes its place.
  it('D1: exercises and routines are kept in IndexedDB, a record each, and no longer in localStorage', async () => {
    storeOwn(own('own-1', 'My fill'))
    const { path } = open('/routines')
    await startNew(path)
    await tap('Save')
    await whenStored()
    const kinds = (await inIndexedDB()).records.map((record) => (record as { kind: string }).kind)
    expect(kinds).toEqual(['exercise', 'routine'])
    expect(stored()).toHaveLength(1)
    // What is left in localStorage are device settings (rule E10).
    expect(Object.keys(localStorage)).toEqual(['stick-figures.metronome'])
  })

  // Before the device store this pinned text in localStorage that was no list. What the old keys hold is
  // now the carry-over's to read (rule D5, in `src/store/__tests__/carryOver.test.ts`); here it is rule D10.
  it.each<[string, unknown]>([
    ['a text', 'routines'],
    ['a list', [routine('r1', 'Warm-up')]],
    ['a routine without its items', { id: 'r1', name: 'Warm-up' }],
    ['a routine of a newer version, whose items the app cannot read', { id: 'r1', name: 'Warm-up', items: [{ id: 'i1', exercise: 'paradiddle' }] }],
  ])('D10: a stored routine whose content is %s is not shown, and stays stored as it is', async (_, doc) => {
    const record = { kind: 'routine', id: 'r1', arrival: 0, state: 'unsent', doc, savedAt: 1, base: null }
    await storeAsItIs(record)
    await startAgain()
    const { path } = open('/routines/r1')
    expect(path()).toBe('/routines')
    expect(tiles()).toHaveLength(1)
    await whenStored()
    expect((await inIndexedDB()).records).toEqual([record])
  })
})
