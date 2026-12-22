import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { Exercise } from './exercise/model'
import type { Routine, RoutineItem } from './routines/model'

// What the catalog's thumbnails ask to have drawn. alphaTab does not run in jsdom, so the notation is
// stubbed by a line that says what was asked for, and the test says when it is drawn and how tall.
const notation = vi.hoisted(() => {
  const asked: { title: string; drawn: () => void }[] = []
  return {
    asked,
    /** The titles of the scores asked for so far, in the order they were asked for. */
    titles: () => asked.map((score) => score.title),
  }
})

vi.mock('./components/LazyScore', async () => {
  const { useEffect, useRef } = await import('react')
  return {
    LazyScore: ({ exercise, onDrawn }: { exercise: Exercise; onDrawn?: () => void }) => {
      const latest = useRef(onDrawn)
      useEffect(() => {
        latest.current = onDrawn
      })
      useEffect(() => {
        const score = { title: exercise.title, drawn: () => latest.current?.() }
        notation.asked.push(score)
        return () => void notation.asked.splice(notation.asked.indexOf(score), 1)
      }, [exercise.title])
      return <span data-score>{`[notation: ${exercise.title} at ${exercise.tempo.start}]`}</span>
    },
  }
})
vi.mock('./editor/SheetEditor', () => ({ default: () => null }))

const ROUTINES = 'stick-figures.routines'
const EXERCISES = 'stick-figures.exercises'
const store = (...routines: Routine[]) => localStorage.setItem(ROUTINES, JSON.stringify(routines))
const routine = (id: string, name: string, ...items: RoutineItem[]): Routine => ({ id, name, items })
const own = (id: string, title: string) => ({
  exercise: { id, title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } satisfies Exercise,
})
const storeOwn = (...items: ReturnType<typeof own>[]) => localStorage.setItem(EXERCISES, JSON.stringify(items))
/** Six of the user's exercises, "Exercise 1" to "Exercise 6", and a routine of all six in that order. */
const SIX = [1, 2, 3, 4, 5, 6].map((n) => own(`own-${n}`, `Exercise ${n}`))
const sixItems = (routineId: string) => SIX.map(({ exercise }, i): RoutineItem => ({ id: `${routineId}-i${i + 1}`, exerciseId: exercise.id, tempo: 80 }))

// --- What jsdom lacks: which tiles are in view, and how tall things are --------------------------

/** The stand-in for the browser's IntersectionObserver: nothing is in view until the test says so. */
const watched: { element: Element; report: (inView: boolean) => void }[] = []
class Watcher {
  private callback: IntersectionObserverCallback
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback
  }
  observe(element: Element) {
    watched.push({ element, report: (inView) => this.callback([{ isIntersecting: inView, target: element } as IntersectionObserverEntry], this as unknown as IntersectionObserver) })
  }
  unobserve() {}
  disconnect() {}
}

/** The sheet's own layout, in its own pixels: the first row starts under the name, each row under the last. */
const FIRST_ROW_TOP = 100
/** A row whose notation is not drawn yet is short: the next row would start well above the cut. */
const UNDRAWN = 150
/** How tall a row is once its notation is drawn, by exercise title. Default: 300. */
let drawnHeights: Record<string, number> = {}
const drawnRows = new WeakSet<Element>()
const isRow = (element: Element) => element.tagName === 'LI' && !!element.closest('article')
/** A long note wraps and makes its row taller: here by 1 px for each of its characters. */
const noteHeight = (row: Element) => row.querySelector('.italic')?.textContent?.length ?? 0
const rowHeight = (row: Element) => {
  const score = row.querySelector('[data-score]')
  if (!score || !drawnRows.has(score)) return UNDRAWN + noteHeight(row)
  const title = /notation: (.*) at/.exec(score.textContent ?? '')?.[1] ?? ''
  return (drawnHeights[title] ?? 300) + noteHeight(row)
}
function rowTop(row: Element): number {
  const before = row.previousElementSibling
  return before ? rowTop(before) + rowHeight(before) : FIRST_ROW_TOP
}

beforeEach(() => {
  localStorage.clear()
  notation.asked.length = 0
  watched.length = 0
  drawnHeights = {}
  vi.stubGlobal('IntersectionObserver', Watcher)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return isRow(this) ? rowHeight(this) : 0
  })
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return isRow(this) ? rowTop(this) : 0
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function open(url: string) {
  const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [url] })
  render(<RouterProvider router={router} />)
}
const tile = (name: string) => screen.getByRole('link', { name: new RegExp(`^${name}`) })
/** Scrolls a routine's tile into view, or out of it. */
const scroll = (name: string, inView = true) =>
  act(() => {
    for (const { element, report } of watched) if (tile(name).contains(element)) report(inView)
  })
/** One score that was asked for is drawn, or drawn again. */
function draw(score: (typeof notation.asked)[number]) {
  const elements = screen.getAllByText(new RegExp(`\\[notation: ${score.title} at`))
  act(() => {
    drawnRows.add(elements.find((element) => !drawnRows.has(element)) ?? elements[0])
    score.drawn()
  })
}
/** The notation asked for is drawn, one score after the other, until nothing more is asked for. */
function drawAll() {
  for (let done = 0; done < notation.asked.length; done++) draw(notation.asked[done])
}
/** The rows of a sheet, as their texts. */
const rows = (sheet: HTMLElement) =>
  within(sheet)
    .queryAllByRole('listitem', { hidden: true })
    .map((row) => row.textContent)

describe('a thumbnail in the catalog', () => {
  it('asks for no score while its tile is out of view, and for its notation once the tile scrolls into view', async () => {
    storeOwn(...SIX)
    store(routine('r1', 'Warm-up', ...sixItems('r1')), routine('r2', 'Fills', ...sixItems('r2')))
    open('/routines')
    expect(notation.titles()).toEqual([])
    await scroll('Warm-up')
    expect(notation.titles()).toEqual(['Exercise 1'])
    expect(tile('Fills').textContent).toBe('Fills6 exercises')
  })

  it('asks for a score only once the one before it is drawn, and for none that lies entirely below the A4 cut', async () => {
    storeOwn(...SIX)
    store(routine('r1', 'Warm-up', ...sixItems('r1')))
    open('/routines')
    await scroll('Warm-up')
    // Rows of 300 from 100 on: the fourth starts at 1000, above the cut at 1075, and the fifth at 1300.
    drawAll()
    expect(notation.titles()).toEqual(['Exercise 1', 'Exercise 2', 'Exercise 3', 'Exercise 4'])
  })

  it('does not take a score that is not drawn yet for a short one, when another is drawn again', async () => {
    storeOwn(...SIX)
    store(routine('r1', 'Warm-up', ...sixItems('r1')))
    open('/routines')
    await scroll('Warm-up')
    draw(notation.asked[0])
    expect(notation.titles()).toEqual(['Exercise 1', 'Exercise 2'])
    draw(notation.asked[0])
    expect(notation.titles()).toEqual(['Exercise 1', 'Exercise 2'])
  })

  it('asks for fewer scores when the exercises are longer', async () => {
    storeOwn(...SIX)
    store(routine('r1', 'Warm-up', ...sixItems('r1')))
    drawnHeights = { 'Exercise 1': 500, 'Exercise 2': 500 }
    open('/routines')
    await scroll('Warm-up')
    // The third row starts at 1100, below the cut.
    drawAll()
    expect(notation.titles()).toEqual(['Exercise 1', 'Exercise 2'])
  })

  it("shows what the top of the routine's sheet shows: the same rows, in the same words", async () => {
    storeOwn(...SIX)
    const items = sixItems('r1')
    items[1] = { ...items[1], tempo: 66, note: 'Slow and even.' }
    store(routine('r1', 'Warm-up', ...items))
    open('/routines')
    await scroll('Warm-up')
    drawAll()
    const thumbnail = rows(tile('Warm-up'))
    expect(within(tile('Warm-up')).getByRole('heading', { name: 'Warm-up', hidden: true })).toBeTruthy()
    await userEvent.click(tile('Warm-up'))
    const sheet = rows(screen.getByRole('article'))
    expect(sheet).toHaveLength(6)
    expect(thumbnail).toEqual(sheet.slice(0, 4))
    expect(thumbnail[1]).toBe('2. Exercise 2Slow and even.[notation: Exercise 2 at 66]')
  })

  it('stays drawn when its tile scrolls out of view again', async () => {
    storeOwn(...SIX)
    store(routine('r1', 'Warm-up', ...sixItems('r1')))
    open('/routines')
    await scroll('Warm-up')
    drawAll()
    await scroll('Warm-up', false)
    expect(rows(tile('Warm-up'))).toHaveLength(4)
  })

  it('shows an edited exercise in every thumbnail that uses it, and the item that now reaches above the cut', async () => {
    storeOwn(...SIX)
    store(routine('r1', 'Warm-up', ...sixItems('r1')), routine('r2', 'Fills', ...sixItems('r2').slice(0, 2)))
    open('/routines')
    await scroll('Warm-up')
    await scroll('Fills')
    drawAll()
    expect(rows(tile('Warm-up'))).toHaveLength(4)

    // Another tab saves the first exercise under a new name, and so much shorter that a fifth row fits.
    drawnHeights = { 'Exercise 1, short': 50 }
    storeOwn(own('own-1', 'Exercise 1, short'), ...SIX.slice(1))
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: EXERCISES })))
    drawAll()
    expect(rows(tile('Warm-up'))[0]).toBe('1. Exercise 1, short[notation: Exercise 1, short at 80]')
    expect(rows(tile('Fills'))[0]).toBe('1. Exercise 1, short[notation: Exercise 1, short at 80]')
    expect(rows(tile('Warm-up'))).toHaveLength(5)
  })

  it('drops the items that an edited exercise pushed entirely below the cut, and asks for them again when they are back', async () => {
    storeOwn(...SIX)
    store(routine('r1', 'Warm-up', ...sixItems('r1')))
    open('/routines')
    await scroll('Warm-up')
    drawAll()

    // Another tab makes the first exercise so long that the third row starts at 1200.
    drawnHeights = { 'Exercise 1, long': 800 }
    storeOwn(own('own-1', 'Exercise 1, long'), ...SIX.slice(1))
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: EXERCISES })))
    drawAll()
    expect(notation.titles()).toEqual(['Exercise 2', 'Exercise 1, long'])

    // And short again: the third row is asked for anew, and the fourth only once the third is drawn.
    storeOwn(...SIX)
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: EXERCISES })))
    draw(notation.asked.find((score) => score.title === 'Exercise 1')!)
    expect(notation.titles()).toEqual(['Exercise 2', 'Exercise 1', 'Exercise 3'])
    draw(notation.asked[0])
    expect(notation.titles()).toEqual(['Exercise 2', 'Exercise 1', 'Exercise 3'])
    drawAll()
    expect(rows(tile('Warm-up'))).toHaveLength(4)
  })

  it('shows an item that another tab adds at the end, when it reaches above the cut', async () => {
    storeOwn(...SIX)
    const items = sixItems('r1')
    store(routine('r1', 'Warm-up', ...items.slice(0, 2)))
    open('/routines')
    await scroll('Warm-up')
    drawAll()
    expect(rows(tile('Warm-up'))).toHaveLength(2)

    // The third row starts at 700, above the cut.
    store(routine('r1', 'Warm-up', ...items.slice(0, 3)))
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: ROUTINES })))
    expect(notation.titles()).toEqual(['Exercise 1', 'Exercise 2', 'Exercise 3'])
  })

  it('shows the item that reaches above the cut once the rows above it move up, though no notation is drawn again', async () => {
    storeOwn(...SIX)
    const items = sixItems('r1')
    // A note of 200 characters makes the first row 500 high: the third ends at 1200, so the fourth starts below the cut.
    store(routine('r1', 'Warm-up', { ...items[0], note: 'Slow. '.repeat(34).slice(0, 200) }, ...items.slice(1)))
    open('/routines')
    await scroll('Warm-up')
    drawAll()
    expect(notation.titles()).toEqual(['Exercise 1', 'Exercise 2', 'Exercise 3'])

    // Another tab takes the note away. No notation changes, but the fourth row now starts at 1000.
    store(routine('r1', 'Warm-up', ...items))
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: ROUTINES })))
    expect(notation.titles()).toEqual(['Exercise 1', 'Exercise 2', 'Exercise 3', 'Exercise 4'])
  })

  it('draws the whole sheet where the browser cannot tell what is in view', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    storeOwn(...SIX)
    store(routine('r1', 'Warm-up', ...sixItems('r1')))
    open('/routines')
    expect(rows(tile('Warm-up'))).toHaveLength(6)
  })
})
