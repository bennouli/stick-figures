import { act, fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { open, tap } from '../test/app'
import { itemList } from '../test/routineScreens'
import { EXERCISES, own, routine, store, stored, storeOwn } from '../test/routines'

// Working on a routine's items in edit state, inside the app. alphaTab does not run in jsdom, so the
// notation is stubbed by a line that says what was asked for: which exercise, at which tempo mark.
vi.mock('../components/LazyScore', async () => ({ LazyScore: (await import('../test/notation')).NotationLine }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

// The stored text itself, not the list `storedOwn` reads from it: what is checked is that nothing wrote it again.
const storedExercises = () => localStorage.getItem(EXERCISES)

beforeEach(() => localStorage.clear())

/** The rows of the item list beside the preview, and each by its title "{n}. {exercise name}". */
const rows = () => within(itemList()).queryAllByRole('listitem')
const titleOf = (row: HTMLElement) => document.getElementById(row.getAttribute('aria-labelledby') ?? '')?.textContent
const titles = () => rows().map(titleOf)
const row = (title: string) => within(itemList()).getByRole('listitem', { name: title })
/** A control inside one row. */
const inRow = (title: string, name: string | RegExp, role = 'button') => within(row(title)).getByRole(role, { name })

/** The rows of the routine sheet on screen, as their text. */
const sheetRows = () =>
  within(screen.getByRole('article'))
    .queryAllByRole('listitem')
    .map((r) => r.textContent)

/** Warm-up: the paradiddle twice with another exercise between, the first with a note. */
const warmUp = () =>
  routine(
    'r1',
    'Warm-up',
    { id: 'i1', exerciseId: 'paradiddle', tempo: 66, note: 'Slow and even.' },
    { id: 'i2', exerciseId: 'rock-8ths', tempo: 80 },
    { id: 'i3', exerciseId: 'paradiddle', tempo: 100 },
  )

describe("an item's row", () => {
  beforeEach(() => store(warmUp()))

  it('shows "{n}. {exercise name}" and the exercise\'s notation at the item tempo', () => {
    open('/routines/r1/edit')
    expect(titles()).toEqual(['1. Single paradiddle', '2. Rock beat – eighths', '3. Single paradiddle'])
    expect(rows().map((r) => r.textContent?.match(/\[notation: .*?\]/)?.[0])).toEqual([
      '[notation: Single paradiddle at 66]',
      '[notation: Rock beat – eighths at 80]',
      '[notation: Single paradiddle at 100]',
    ])
  })

  it('has no field for the exercise name', () => {
    open('/routines/r1/edit')
    expect(within(itemList()).queryAllByRole('textbox')).toEqual([])
  })
})

describe('removing an item', () => {
  beforeEach(() => store(warmUp()))

  it('removes that item and not the other item of the same exercise; the rows and the sheet renumber', async () => {
    open('/routines/r1/edit')
    await userEvent.click(within(rows()[0]).getByRole('button', { name: 'Remove from routine' }))
    expect(titles()).toEqual(['1. Rock beat – eighths', '2. Single paradiddle'])
    expect(sheetRows()).toEqual(['1. Rock beat – eighths[notation: Rock beat – eighths at 80]', '2. Single paradiddle[notation: Single paradiddle at 100]'])
  })

  it('is stored only by Save', async () => {
    const before = stored()
    const { path } = open('/routines/r1/edit')
    await userEvent.click(inRow('2. Rock beat – eighths', 'Remove from routine'))
    expect(stored()).toEqual(before)
    await tap('Save')
    expect(path()).toBe('/routines/r1')
    expect(stored()[0].items).toEqual([warmUp().items[0], warmUp().items[2]])
  })

  it('makes the routine dirty; Discard restores the routine as it was', async () => {
    const before = stored()
    const { path } = open('/routines/r1/edit')
    await userEvent.click(inRow('2. Rock beat – eighths', 'Remove from routine'))
    await tap('Cancel')
    await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    await tap('Discard')
    expect(path()).toBe('/routines/r1')
    expect(sheetRows()).toHaveLength(3)
    expect(stored()).toEqual(before)
  })

  it('the last item removed leaves an empty routine', async () => {
    store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'shuffle', tempo: 90 }))
    open('/routines/r1/edit')
    await userEvent.click(inRow('1. Shuffle', 'Remove from routine'))
    expect(screen.getByText('This routine is empty.')).toBeTruthy()
    expect(sheetRows()).toEqual([])
  })
})

/** The popover of the item tempo that is open, and a step button in it. */
const tempoPopover = () => screen.findByRole('dialog', { name: 'Item tempo' })
const step = async (name: string) => userEvent.click(within(await tempoPopover()).getByRole('button', { name }))

describe('the item tempo', () => {
  it('is a button on the row that opens a popover with −5, −1, the tempo, +1 and +5', async () => {
    store(warmUp())
    open('/routines/r1/edit')
    expect(screen.queryByRole('dialog', { name: 'Item tempo' })).toBeNull()
    await userEvent.click(inRow('2. Rock beat – eighths', 'Tempo 80, change'))
    const popover = await tempoPopover()
    expect(within(popover).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['5 BPM slower', '1 BPM slower', '1 BPM faster', '5 BPM faster'])
    expect(popover.textContent).toBe('−5−180+1+5')
  })

  it('each step changes the tempo on the row, in the popover and as the tempo mark on the sheet', async () => {
    store(warmUp())
    open('/routines/r1/edit')
    await userEvent.click(inRow('2. Rock beat – eighths', 'Tempo 80, change'))
    await step('5 BPM faster')
    await step('1 BPM faster')
    expect((await tempoPopover()).textContent).toBe('−5−186+1+5')
    expect(inRow('2. Rock beat – eighths', 'Tempo 86, change')).toBeTruthy()
    expect(row('2. Rock beat – eighths').textContent).toContain('[notation: Rock beat – eighths at 86]')
    expect(sheetRows()[1]).toBe('2. Rock beat – eighths[notation: Rock beat – eighths at 86]')
    await step('5 BPM slower')
    await step('5 BPM slower')
    await step('1 BPM slower')
    expect(sheetRows()[1]).toBe('2. Rock beat – eighths[notation: Rock beat – eighths at 75]')
  })

  it('changes neither the exercise nor another item of the same exercise', async () => {
    storeOwn(own('own-1', 'My fill', 92))
    store(routine('r1', 'Fills', { id: 'i1', exerciseId: 'own-1', tempo: 92 }, { id: 'i2', exerciseId: 'own-1', tempo: 92 }))
    const exercises = storedExercises()
    open('/routines/r1/edit')
    await userEvent.click(inRow('2. My fill', 'Tempo 92, change'))
    await step('5 BPM faster')
    expect(sheetRows()).toEqual(['1. My fill[notation: My fill at 92]', '2. My fill[notation: My fill at 97]'])
    await userEvent.keyboard('{Escape}')
    await tap('Save')
    expect(stored()[0].items).toEqual([
      { id: 'i1', exerciseId: 'own-1', tempo: 92 },
      { id: 'i2', exerciseId: 'own-1', tempo: 97 },
    ])
    expect(storedExercises()).toBe(exercises)
    // The exercise still starts at its own tempo: a new item of it takes that, not the changed one.
    await tap('Edit')
    await tap('Add exercises')
    await tap(/^My fill/)
    await tap('Done')
    expect(sheetRows()[2]).toBe('3. My fill[notation: My fill at 92]')
  })

  it("stays inside the metronome's range, 20 to 300", async () => {
    store(routine('r1', 'Edges', { id: 'i1', exerciseId: 'shuffle', tempo: 22 }, { id: 'i2', exerciseId: 'shuffle', tempo: 297 }))
    open('/routines/r1/edit')
    await userEvent.click(inRow('1. Shuffle', 'Tempo 22, change'))
    await step('5 BPM slower')
    expect(inRow('1. Shuffle', 'Tempo 20, change')).toBeTruthy()
    await step('1 BPM slower')
    expect(inRow('1. Shuffle', 'Tempo 20, change')).toBeTruthy()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(inRow('2. Shuffle', 'Tempo 297, change'))
    await step('5 BPM faster')
    expect(inRow('2. Shuffle', 'Tempo 300, change')).toBeTruthy()
  })

  it('makes the routine dirty; Discard restores the routine as it was, and nothing is stored before Save', async () => {
    store(warmUp())
    const before = stored()
    const { path } = open('/routines/r1/edit')
    await userEvent.click(inRow('1. Single paradiddle', 'Tempo 66, change'))
    await step('1 BPM faster')
    await userEvent.keyboard('{Escape}')
    expect(stored()).toEqual(before)
    await tap('Cancel')
    await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    await tap('Discard')
    expect(path()).toBe('/routines/r1')
    expect(sheetRows()[0]).toBe('1. Single paradiddleSlow and even.[notation: Single paradiddle at 66]')
    expect(stored()).toEqual(before)
  })
})

const noteField = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Note' })

describe("an item's note", () => {
  beforeEach(() => store(warmUp()))

  it('stands in its row with a pen that edits it; an item without one has Add note', () => {
    open('/routines/r1/edit')
    expect(within(row('1. Single paradiddle')).getByText('Slow and even.')).toBeTruthy()
    expect(inRow('1. Single paradiddle', 'Edit note')).toBeTruthy()
    expect(within(row('1. Single paradiddle')).queryByRole('button', { name: 'Add note' })).toBeNull()
    expect(inRow('2. Rock beat – eighths', 'Add note')).toBeTruthy()
    expect(within(row('2. Rock beat – eighths')).queryByRole('button', { name: 'Edit note' })).toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Note' })).toBeNull()
  })

  it('Add note turns into a text field, and what is typed shows on the sheet at once', async () => {
    open('/routines/r1/edit')
    await userEvent.click(inRow('2. Rock beat – eighths', 'Add note'))
    expect(document.activeElement).toBe(noteField())
    expect(noteField().placeholder).toBe('Note for this exercise in this routine')
    await userEvent.keyboard('Hi-hat tight')
    expect(sheetRows()[1]).toBe('2. Rock beat – eighthsHi-hat tight[notation: Rock beat – eighths at 80]')
  })

  it('the pen turns the note into a text field that holds it', async () => {
    open('/routines/r1/edit')
    await userEvent.click(inRow('1. Single paradiddle', 'Edit note'))
    expect(noteField().value).toBe('Slow and even.')
    expect(document.activeElement).toBe(noteField())
    await userEvent.keyboard(' Left hand leads.')
    expect(sheetRows()[0]).toBe('1. Single paradiddleSlow and even. Left hand leads.[notation: Single paradiddle at 66]')
  })

  it('Enter ends the editing, and so does a tap elsewhere', async () => {
    open('/routines/r1/edit')
    await userEvent.click(inRow('2. Rock beat – eighths', 'Add note'))
    await userEvent.keyboard('Hi-hat tight{Enter}')
    expect(screen.queryByRole('textbox', { name: 'Note' })).toBeNull()
    expect(within(row('2. Rock beat – eighths')).getByText('Hi-hat tight')).toBeTruthy()
    await userEvent.click(inRow('2. Rock beat – eighths', 'Edit note'))
    await userEvent.keyboard('.')
    await userEvent.click(screen.getByRole('textbox', { name: 'Routine name' }))
    expect(screen.queryByRole('textbox', { name: 'Note' })).toBeNull()
    expect(within(row('2. Rock beat – eighths')).getByText('Hi-hat tight.')).toBeTruthy()
  })

  it('an emptied note is no note: the row has Add note again and the sheet shows none', async () => {
    open('/routines/r1/edit')
    await userEvent.click(inRow('1. Single paradiddle', 'Edit note'))
    await userEvent.clear(noteField())
    expect(noteField().value).toBe('')
    await userEvent.keyboard('{Enter}')
    expect(inRow('1. Single paradiddle', 'Add note')).toBeTruthy()
    expect(sheetRows()[0]).toBe('1. Single paradiddle[notation: Single paradiddle at 66]')
    await tap('Save')
    expect(stored()[0].items[0]).toEqual({ id: 'i1', exerciseId: 'paradiddle', tempo: 66 })
  })

  it('changes neither the exercise nor another item of the same exercise, and is stored only by Save', async () => {
    storeOwn(own('own-1', 'My fill', 92))
    store(routine('r1', 'Fills', { id: 'i1', exerciseId: 'own-1', tempo: 92 }, { id: 'i2', exerciseId: 'own-1', tempo: 92 }))
    const exercises = storedExercises()
    const before = stored()
    open('/routines/r1/edit')
    await userEvent.click(inRow('2. My fill', 'Add note'))
    await userEvent.keyboard('Twice as loud{Enter}')
    expect(sheetRows()).toEqual(['1. My fill[notation: My fill at 92]', '2. My fillTwice as loud[notation: My fill at 92]'])
    expect(inRow('1. My fill', 'Add note')).toBeTruthy()
    expect(stored()).toEqual(before)
    await tap('Save')
    expect(stored()[0].items).toEqual([
      { id: 'i1', exerciseId: 'own-1', tempo: 92 },
      { id: 'i2', exerciseId: 'own-1', tempo: 92, note: 'Twice as loud' },
    ])
    expect(storedExercises()).toBe(exercises)
  })

  it('makes the routine dirty; Discard restores the routine as it was', async () => {
    const before = stored()
    const { path } = open('/routines/r1/edit')
    await userEvent.click(inRow('1. Single paradiddle', 'Edit note'))
    await userEvent.keyboard(' Faster next week.{Enter}')
    await tap('Cancel')
    await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    await tap('Discard')
    expect(path()).toBe('/routines/r1')
    expect(sheetRows()[0]).toBe('1. Single paradiddleSlow and even.[notation: Single paradiddle at 66]')
    expect(stored()).toEqual(before)
  })

  it('a note written and emptied again is no unsaved change', async () => {
    const { path } = open('/routines/r1/edit')
    await userEvent.click(inRow('2. Rock beat – eighths', 'Add note'))
    await userEvent.keyboard('Hi')
    await userEvent.clear(noteField())
    await tap('Cancel')
    expect(path()).toBe('/routines/r1')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})

/**
 * jsdom lays nothing out, and a drag goes by where the rows are. So each row is given a place: 300 wide,
 * 90 high, one under the other with 10 between, in the order they are in the list at that moment. The
 * list is the box around them. `heights` makes the rows at the first places as high as it says instead.
 */
function layOutRows(heights: number[] = []) {
  const isList = (el: Element | null) => el?.getAttribute('aria-label') === 'Exercises in this routine'
  const height = (place: number) => heights[place] ?? 90
  /** Where the row at a place begins: under the rows before it. */
  const top = (place: number): number => (place === 0 ? 0 : top(place - 1) + height(place - 1) + 10)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (isList(this)) return new DOMRect(0, 0, 300, top(this.children.length) - 10)
    const list = this.parentElement
    const place = this.tagName === 'LI' && isList(list) ? [...list!.children].indexOf(this) : -1
    return place === -1 ? new DOMRect() : new DOMRect(0, top(place), 300, height(place))
  })
}
/** How far down a row is moved from its place while it is dragged, in px. */
const movedDown = (row: HTMLElement) => Number(/^translate3d\(0px, (-?[\d.]+)px, 0px\)/.exec(row.style.transform)?.[1])
/** The drag library takes its measurements and listens for the next key a moment after each step. */
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)))
const press = async (key: string) => {
  await userEvent.keyboard(key)
  await settle()
}

describe('reordering by drag', () => {
  beforeEach(() => {
    store(warmUp())
    layOutRows()
  })
  afterEach(() => vi.restoreAllMocks())

  it('every row has a handle that is enabled, also the only row of a routine', async () => {
    open('/routines/r1/edit')
    for (const r of rows()) {
      const handle = within(r).getByRole<HTMLButtonElement>('button', { name: 'Drag to reorder' })
      expect(handle.disabled).toBe(false)
      expect(handle.getAttribute('aria-disabled')).toBe('false')
    }
    await userEvent.click(within(rows()[0]).getByRole('button', { name: 'Remove from routine' }))
    await userEvent.click(within(rows()[0]).getByRole('button', { name: 'Remove from routine' }))
    expect(inRow('1. Single paradiddle', 'Drag to reorder').getAttribute('aria-disabled')).toBe('false')
  })

  it('puts the item where it was dropped and renumbers the rows; the sheet follows', async () => {
    open('/routines/r1/edit')
    // The first row, the paradiddle at 66, is picked up by its handle, moved down two places and dropped.
    within(rows()[0]).getByRole('button', { name: 'Drag to reorder' }).focus()
    await press(' ')
    await press('{ArrowDown}')
    await press('{ArrowDown}')
    await press(' ')
    expect(titles()).toEqual(['1. Rock beat – eighths', '2. Single paradiddle', '3. Single paradiddle'])
    expect(sheetRows()).toEqual([
      '1. Rock beat – eighths[notation: Rock beat – eighths at 80]',
      '2. Single paradiddle[notation: Single paradiddle at 100]',
      '3. Single paradiddleSlow and even.[notation: Single paradiddle at 66]',
    ])
  })

  it('while a row is held, every row already shows the number it would get', async () => {
    open('/routines/r1/edit')
    within(rows()[0]).getByRole('button', { name: 'Drag to reorder' }).focus()
    await press(' ')
    await press('{ArrowDown}')
    // The rows themselves change places only on the drop; the sheet follows then, too.
    expect(titles()).toEqual(['2. Single paradiddle', '1. Rock beat – eighths', '3. Single paradiddle'])
    expect(sheetRows()[0]).toBe('1. Single paradiddleSlow and even.[notation: Single paradiddle at 66]')
    await press(' ')
    expect(titles()).toEqual(['1. Rock beat – eighths', '2. Single paradiddle', '3. Single paradiddle'])
  })

  it('moves one row at a time: the last row up one place lands between the other two', async () => {
    open('/routines/r1/edit')
    within(rows()[2]).getByRole('button', { name: 'Drag to reorder' }).focus()
    await press(' ')
    await press('{ArrowUp}')
    await press(' ')
    expect(titles()).toEqual(['1. Single paradiddle', '2. Single paradiddle', '3. Rock beat – eighths'])
    expect(sheetRows()).toEqual([
      '1. Single paradiddleSlow and even.[notation: Single paradiddle at 66]',
      '2. Single paradiddle[notation: Single paradiddle at 100]',
      '3. Rock beat – eighths[notation: Rock beat – eighths at 80]',
    ])
  })

  it('Escape puts the row back where it was picked up', async () => {
    open('/routines/r1/edit')
    within(rows()[0]).getByRole('button', { name: 'Drag to reorder' }).focus()
    await press(' ')
    await press('{ArrowDown}')
    await press('{Escape}')
    expect(titles()).toEqual(['1. Single paradiddle', '2. Rock beat – eighths', '3. Single paradiddle'])
    expect(sheetRows()[0]).toBe('1. Single paradiddleSlow and even.[notation: Single paradiddle at 66]')
  })

  it('the new order is stored only by Save, with every item as it was', async () => {
    const before = stored()
    const { path } = open('/routines/r1/edit')
    within(rows()[0]).getByRole('button', { name: 'Drag to reorder' }).focus()
    await press(' ')
    await press('{ArrowDown}')
    await press(' ')
    expect(stored()).toEqual(before)
    await tap('Save')
    expect(path()).toBe('/routines/r1')
    const [first, second, third] = warmUp().items
    expect(stored()[0].items).toEqual([second, first, third])
  })

  it('makes the routine dirty; Discard restores the order as it was', async () => {
    const before = stored()
    const { path } = open('/routines/r1/edit')
    within(rows()[0]).getByRole('button', { name: 'Drag to reorder' }).focus()
    await press(' ')
    await press('{ArrowDown}')
    await press(' ')
    await tap('Cancel')
    await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    await tap('Discard')
    expect(path()).toBe('/routines/r1')
    expect(sheetRows()[0]).toBe('1. Single paradiddleSlow and even.[notation: Single paradiddle at 66]')
    expect(stored()).toEqual(before)
  })

  it('a row dropped where it was picked up is no unsaved change', async () => {
    const { path } = open('/routines/r1/edit')
    within(rows()[0]).getByRole('button', { name: 'Drag to reorder' }).focus()
    await press(' ')
    await press(' ')
    await tap('Cancel')
    expect(path()).toBe('/routines/r1')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('goes by the items, so one whose exercise cannot be found, and so has no row, does not shift the drop', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'shuffle', tempo: 90 }, { id: 'i2', exerciseId: 'own-1', tempo: 66 }, { id: 'i3', exerciseId: 'paradiddle', tempo: 100 }))
    open('/routines/r1/edit')
    // The exercise goes in another tab while the routine is being edited: its item is still in the
    // routine as it was when edit state began, without a row.
    localStorage.removeItem(EXERCISES)
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: EXERCISES })))
    expect(titles()).toEqual(['1. Shuffle', '2. Single paradiddle'])
    within(rows()[1]).getByRole('button', { name: 'Drag to reorder' }).focus()
    await press(' ')
    await press('{ArrowUp}')
    await press(' ')
    expect(titles()).toEqual(['1. Single paradiddle', '2. Shuffle'])
    await tap('Save')
    // Dropped on the shuffle, the paradiddle lands before it; the item without a row is not counted as a
    // place, and is not stored again.
    expect(stored()[0].items.map((item) => item.id)).toEqual(['i3', 'i1'])
  })

  it('with a mouse: the handle is pressed, the row is moved over another place and let go there', async () => {
    open('/routines/r1/edit')
    // The first row lies at 0 to 90, the third at 200 to 290.
    fireEvent.mouseDown(within(rows()[0]).getByRole('button', { name: 'Drag to reorder' }), { button: 0, clientX: 20, clientY: 45 })
    await settle()
    fireEvent.mouseMove(document, { clientX: 20, clientY: 245 })
    await settle()
    expect(titles()).toEqual(['3. Single paradiddle', '1. Rock beat – eighths', '2. Single paradiddle'])
    fireEvent.mouseUp(document)
    await settle()
    expect(titles()).toEqual(['1. Rock beat – eighths', '2. Single paradiddle', '3. Single paradiddle'])
    expect(sheetRows()[2]).toBe('3. Single paradiddleSlow and even.[notation: Single paradiddle at 66]')
  })

  it('a row dragged past the last place stays there: further down it would be more of the sidebar to scroll to, and held at the edge the list would scroll on after it without end', async () => {
    open('/routines/r1/edit')
    fireEvent.mouseDown(within(rows()[0]).getByRole('button', { name: 'Drag to reorder' }), { button: 0, clientX: 20, clientY: 45 })
    await settle()
    // The pointer goes 1000 px down. The list ends at 290, so the row, 90 high, goes down by 200 and no further.
    fireEvent.mouseMove(document, { clientX: 20, clientY: 1045 })
    await settle()
    expect(movedDown(rows()[0])).toBe(200)
    expect(titles()).toEqual(['3. Single paradiddle', '1. Rock beat – eighths', '2. Single paradiddle'])
    fireEvent.mouseUp(document)
    await settle()
    expect(titles()).toEqual(['1. Rock beat – eighths', '2. Single paradiddle', '3. Single paradiddle'])
  })

  it('a row dragged past the last place stays there while the list scrolls under it, as a list longer than the sidebar does', async () => {
    open('/routines/r1/edit')
    const sidebar = rows()[0].closest('ol')!.parentElement!
    sidebar.style.overflowY = 'auto'
    fireEvent.mouseDown(within(rows()[0]).getByRole('button', { name: 'Drag to reorder' }), { button: 0, clientX: 20, clientY: 45 })
    await settle()
    fireEvent.mouseMove(document, { clientX: 20, clientY: 195 })
    await settle()
    expect(movedDown(rows()[0])).toBe(150)
    const scrollTo = async (y: number) => {
      sidebar.scrollTop = y
      fireEvent.scroll(sidebar)
      await settle()
    }
    // The pointer stays where it is. What is scrolled is added to the way the row has gone, up to the last place.
    await scrollTo(30)
    expect(movedDown(rows()[0])).toBe(180)
    await scrollTo(100)
    expect(movedDown(rows()[0])).toBe(200)
    await scrollTo(300)
    expect(movedDown(rows()[0])).toBe(200)
    fireEvent.mouseUp(document)
    await settle()
    expect(titles()).toEqual(['1. Rock beat – eighths', '2. Single paradiddle', '3. Single paradiddle'])
  })

  it('a row dragged past the first place stays there', async () => {
    open('/routines/r1/edit')
    const handle = within(rows()[2]).getByRole('button', { name: 'Drag to reorder' })
    fireEvent.touchStart(handle, { touches: [{ clientX: 20, clientY: 245 }] })
    await settle()
    fireEvent.touchMove(handle, { touches: [{ clientX: 20, clientY: -755 }] })
    await settle()
    expect(movedDown(rows()[2])).toBe(-200)
    fireEvent.touchEnd(handle, { changedTouches: [{ clientX: 20, clientY: -755 }] })
    await settle()
    expect(titles()).toEqual(['1. Single paradiddle', '2. Single paradiddle', '3. Rock beat – eighths'])
  })

  it('a row held over a row of another height is moved there and keeps its own height: it is not stretched to the other', async () => {
    // The first row is 120 high and lies at 0 to 120, the third is 90 high and lies at 230 to 320.
    layOutRows([120])
    open('/routines/r1/edit')
    fireEvent.mouseDown(within(rows()[2]).getByRole('button', { name: 'Drag to reorder' }), { button: 0, clientX: 20, clientY: 275 })
    await settle()
    fireEvent.mouseMove(document, { clientX: 20, clientY: 60 })
    await settle()
    expect(titles()).toEqual(['2. Single paradiddle', '3. Rock beat – eighths', '1. Single paradiddle'])
    // The rows it passed make room for a row of its height, 90 and the 10 between two rows.
    expect(rows().map(movedDown)).toEqual([100, 100, -215])
    // Scaled to the row it is over, it would be drawn 120 high.
    expect(rows()[2].style.transform).not.toContain('scale')
    fireEvent.mouseUp(document)
    await settle()
    expect(titles()).toEqual(['1. Single paradiddle', '2. Single paradiddle', '3. Rock beat – eighths'])
  })

  it('with a finger: the handle is touched, the row is moved over another place and let go there', async () => {
    open('/routines/r1/edit')
    const handle = within(rows()[2]).getByRole('button', { name: 'Drag to reorder' })
    fireEvent.touchStart(handle, { touches: [{ clientX: 20, clientY: 245 }] })
    await settle()
    // A finger's moves are reported to the element it first touched, wherever it goes.
    fireEvent.touchMove(handle, { touches: [{ clientX: 20, clientY: 145 }] })
    await settle()
    expect(titles()).toEqual(['1. Single paradiddle', '3. Rock beat – eighths', '2. Single paradiddle'])
    fireEvent.touchEnd(handle, { changedTouches: [{ clientX: 20, clientY: 145 }] })
    await settle()
    expect(titles()).toEqual(['1. Single paradiddle', '2. Single paradiddle', '3. Rock beat – eighths'])
  })
})
