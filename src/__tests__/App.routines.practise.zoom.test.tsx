import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Exercise } from '../exercise/model'
import { open, tap } from '../test/app'
import { resizeTo, watchSizes } from '../test/room'
import { store, warmUpOfThree } from '../test/routines'

// The zoom of the paper while practising, inside the app. alphaTab does not run in jsdom, so the notation
// is a line that says what was asked for, with a drawing that has one staff line as alphaTab draws it.
vi.mock('../components/LazyScore', () => ({
  LazyScore: ({ exercise, scale }: { exercise: Exercise; scale: number }) => (
    <span>
      {`[notation: ${exercise.title} at scale ${scale}]`}
      <svg>
        <rect />
      </svg>
    </span>
  ),
}))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))
vi.mock('../audio/metronome', async (original) => ({
  ...(await original<typeof import('../audio/metronome')>()),
  Metronome: (await import('../test/metronomeEngine')).SilentEngine,
}))

beforeEach(() => {
  localStorage.clear()
  watchSizes()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Warm-up, whose first item has a note. */
const warmUp = () => {
  const routine = warmUpOfThree()
  routine.items[0].note = 'Slow and even.'
  return routine
}

const paper = () => screen.getByRole('article')
const zoom = () => screen.getByRole('group', { name: 'Zoom' })
/** The scale the zoom control shows, such as "100 %". */
const shown = () =>
  within(zoom())
    .getByRole('button', { name: /^Zoom \d+ %, change$/ })
    .textContent?.replace(/\s/g, ' ')
const zoomOut = () => within(zoom()).getByRole<HTMLButtonElement>('button', { name: 'Zoom out' })
const zoomIn = () => within(zoom()).getByRole<HTMLButtonElement>('button', { name: 'Zoom in' })
const texts = (items: HTMLElement[]) => items.map((item) => item.textContent?.replace(/\s/g, ' '))
/** The scale the paper's content is drawn at, and what is drawn at it. */
const zoomed = () => paper().querySelector<HTMLElement>('[style*="zoom"]')!

describe('the paper while practising', () => {
  it('has the zoom control and starts at 100 %, with the notation at a scale of 1.5', async () => {
    store(warmUp())
    resizeTo(390, 500)
    open('/routines/r1/practise')
    expect(shown()).toBe('100 %')
    // The notation is not made smaller for a narrow paper: the paper scrolls.
    expect(await within(paper()).findByText(/\[notation/)).toHaveProperty('textContent', '[notation: Single paradiddle at scale 1.5]')
  })

  it('steps through the levels from 25 % to 200 % with − and +', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    for (const level of [125, 150, 175, 200]) {
      await userEvent.click(zoomIn())
      expect(shown()).toBe(`${level} %`)
    }
    expect(zoomIn().disabled).toBe(true)
    for (const level of [175, 150, 125, 100, 75, 50, 25]) {
      await userEvent.click(zoomOut())
      expect(shown()).toBe(`${level} %`)
    }
    expect(zoomOut().disabled).toBe(true)
  })

  it('offers the levels in its selector, with the current one marked, and no Fit to screen', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap(/^Zoom 100 %, change$/)
    const menu = await screen.findByRole('menu')
    expect(texts(within(menu).getAllByRole('menuitemradio'))).toEqual(['25 %', '50 %', '75 %', '100 %', '125 %', '150 %', '175 %', '200 %'])
    expect(texts(within(menu).getAllByRole('menuitemradio', { checked: true }))).toEqual(['100 %'])

    await tap(/^150\s%$/, 'menuitemradio')
    expect(shown()).toBe('150 %')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  })

  it('scales the title, the note and the notation together', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    expect(zoomed().style.zoom).toBe('1')
    expect(zoomed().textContent).toBe('1. Single paradiddleSlow and even.[notation: Single paradiddle at scale 1.5]')
    await userEvent.click(zoomIn())
    expect(zoomed().style.zoom).toBe('1.25')
    // The notation is the same one, at its own scale: the paper is what is zoomed.
    expect(zoomed().textContent).toBe('1. Single paradiddleSlow and even.[notation: Single paradiddle at scale 1.5]')
  })

  it('is not part of the paper it lies over', () => {
    store(warmUp())
    open('/routines/r1/practise')
    expect(paper().contains(zoom())).toBe(false)
  })

  it('keeps its zoom from item to item, starts at 100 % again on every entry, and stores nothing', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    const before = { ...localStorage }
    await userEvent.click(zoomIn())
    await tap('Next')
    expect(shown()).toBe('125 %')
    expect({ ...localStorage }).toEqual(before)
    expect({ ...sessionStorage }).toEqual({})

    await tap('Stop practising')
    await tap('Practise')
    expect(shown()).toBe('100 %')
  })

  it('starts the title where the staff lines start at every zoom, where the browser measures in px of the screen', async () => {
    // jsdom lays nothing out, so the places are given, in px of the screen: at 200 % the text starts at
    // 44 and is 2000 px wide where its own width is 1000, and a staff line of 3 px starts at 130.
    const box = (left: number, width: number, height: number) => ({ left, width, height }) as DOMRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const scale = parseFloat(zoomed().style.zoom)
      return this.tagName === 'rect' ? box(44 + 43 * scale, 591 * scale, 1.5 * scale) : box(44, 1000 * scale, 60 * scale)
    })
    store(warmUp())
    resizeTo(1000, 600)
    open('/routines/r1/practise')
    const indented = within(paper()).getByRole('heading').parentElement!
    expect(indented.style.paddingLeft).toBe('43px')
    for (const _ of [125, 150, 175, 200]) await userEvent.click(zoomIn())
    expect(shown()).toBe('200 %')
    expect(indented.style.paddingLeft).toBe('43px')
    for (const _ of [175, 150, 125, 100, 75, 50, 25]) await userEvent.click(zoomOut())
    expect(indented.style.paddingLeft).toBe('43px')
  })
})

describe('the zoom control beside the list while practising', () => {
  const sidebar = () => screen.getByRole('complementary', { name: 'Exercise list' })
  /** How many px at the right edge of the paper the zoom control stays out of. */
  const keptClearOnTheRight = () => parseFloat(zoom().parentElement!.style.paddingRight)

  it('stays clear of the list that floats over the paper, and is in the corner when the list stands or is hidden', async () => {
    store(warmUp())
    // Wide enough for the 288 px list to stand beside the paper.
    resizeTo(1132, 600)
    open('/routines/r1/practise')
    expect(keptClearOnTheRight()).toBe(12)
    await tap('Show list')
    expect(sidebar().getAttribute('data-placement')).toBe('standing')
    expect(keptClearOnTheRight()).toBe(12)

    resizeTo(772, 1000)
    expect(sidebar().getAttribute('data-placement')).toBe('floating')
    expect(keptClearOnTheRight()).toBe(288 + 12)
  })
})
