import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Exercise } from '../exercise/model'
import { open, tap } from '../test/app'
import { resizeTo, watchSizes } from '../test/room'
import { paper } from '../test/routineScreens'
import { everythingStored, store, warmUpOfThree } from '../test/routines'
import { drawnAt, keptClearOnTheRight, pageBox, pageScroller, shownScale, texts, zoomControl, zoomIn, zoomOut } from '../test/zoom'

// The zoom of the paper while practising, inside the app. alphaTab does not run in jsdom, so the notation
// is a line that says what was asked for.
vi.mock('../components/LazyScore', () => ({
  LazyScore: ({ exercise, scale }: { exercise: Exercise; scale: number }) => (
    <span>{`[notation: ${exercise.title} at scale ${scale}]`}</span>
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

describe('the paper while practising', () => {
  it('starts fitted to the width of its area, with the item drawn at the scale of the routine sheet', async () => {
    store(warmUp())
    resizeTo(380, 500)
    open('/routines/r1/practise')
    // 380 / 760: the page is as wide as the area. That it is then 537 px high in 500 plays no part.
    expect(shownScale()).toBe('50 %')
    expect(drawnAt()).toBe('0.5')
    expect(pageBox().style.width).toBe('380px')
    expect(await within(paper()).findByText(/\[notation/)).toHaveProperty('textContent', '[notation: Single paradiddle at scale 1.2]')
  })

  it('follows the width of its area, and is never shown wider than 1280 px', () => {
    store(warmUp())
    resizeTo(1140, 600)
    open('/routines/r1/practise')
    expect(drawnAt()).toBe('1.5')
    resizeTo(570, 900)
    expect(drawnAt()).toBe('0.75')
    // 1280 / 760, in an area of 2000 px.
    resizeTo(2000, 1200)
    expect(drawnAt()).toBe('1.684')
    expect(shownScale()).toBe('168 %')
  })

  it('steps through the levels from 25 % to 200 % with − and +', async () => {
    store(warmUp())
    // In a room without a size the page is at full size.
    open('/routines/r1/practise')
    for (const level of [125, 150, 175, 200]) {
      await userEvent.click(zoomIn())
      expect(shownScale()).toBe(`${level} %`)
    }
    expect(zoomIn().disabled).toBe(true)
    for (const level of [175, 150, 125, 100, 75, 50, 25]) {
      await userEvent.click(zoomOut())
      expect(shownScale()).toBe(`${level} %`)
    }
    expect(zoomOut().disabled).toBe(true)
  })

  it('offers Fit to width and the levels in its selector, with the current one marked', async () => {
    store(warmUp())
    resizeTo(380, 500)
    open('/routines/r1/practise')
    await tap(/^Zoom 50 %, change$/)
    const menu = await screen.findByRole('menu')
    expect(texts(within(menu).getAllByRole('menuitemradio'))).toEqual(['Fit to width', '25 %', '50 %', '75 %', '100 %', '125 %', '150 %', '175 %', '200 %'])
    // Fitted, not at the level it happens to equal.
    expect(texts(within(menu).getAllByRole('menuitemradio', { checked: true }))).toEqual(['Fit to width'])

    await tap(/^150\s%$/, 'menuitemradio')
    expect(shownScale()).toBe('150 %')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    // A level stays when the area changes; Fit to width follows it again.
    resizeTo(570, 500)
    expect(shownScale()).toBe('150 %')
    await tap(/^Zoom 150 %, change$/)
    await tap('Fit to width', 'menuitemradio')
    expect(shownScale()).toBe('75 %')
  })

  it('scales the page with all that is on it, and lays nothing out again', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    expect(drawnAt()).toBe('1')
    expect(paper().textContent).toBe('1. Single paradiddleSlow and even.[notation: Single paradiddle at scale 1.2]')
    await userEvent.click(zoomIn())
    expect(drawnAt()).toBe('1.25')
    // The notation is the same one, at its own scale: the page is what is zoomed.
    expect(paper().textContent).toBe('1. Single paradiddleSlow and even.[notation: Single paradiddle at scale 1.2]')
  })

  it('fills its area in height at every zoom, with the exercise free to make it higher', async () => {
    store(warmUp())
    resizeTo(380, 500)
    open('/routines/r1/practise')
    // In the paper's own px: 500 px of the screen are 1000 at 50 %, 666 at 75 %, 500 at 100 %.
    expect(paper().style.minHeight).toBe('1000px')
    await userEvent.click(zoomIn())
    expect(paper().style.minHeight).toBe('666px')
    await userEvent.click(zoomIn())
    expect(paper().style.minHeight).toBe('500px')
    resizeTo(380, 300)
    expect(paper().style.minHeight).toBe('300px')
  })

  it('is no higher than an A4 page of its width where the area is higher than that', async () => {
    store(warmUp())
    // Fitted to 380 px the paper is at 50 %: 700 px of the screen are 1400 of its own, more than A4's 1074.86.
    resizeTo(380, 700)
    open('/routines/r1/practise')
    expect(parseFloat(paper().style.minHeight)).toBeCloseTo((760 * 297) / 210, 1)
    // Zoomed out the area is higher still in the paper's px, and the paper stays A4.
    await userEvent.click(zoomOut())
    expect(parseFloat(paper().style.minHeight)).toBeCloseTo((760 * 297) / 210, 1)
  })

  it('ends above the scrollbar where it is wider than its area, so a short exercise is not scrolled down as well', async () => {
    // A browser whose scrollbars take 15 px: the area of 395 px has room for a page of 380.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.clientWidth + 15
    })
    store(warmUp())
    resizeTo(395, 500)
    open('/routines/r1/practise')
    // Fitted, nothing is scrolled sideways: the paper has the whole height, 500 px of the screen at 50 %.
    expect(shownScale()).toBe('50 %')
    expect(paper().style.minHeight).toBe('1000px')
    // At 75 % the paper is 570 px wide in 395: the scrollbar below it leaves 485 px, 646 of the paper's own.
    await userEvent.click(zoomIn())
    expect(paper().style.minHeight).toBe('646px')
    // In an area of 580 px the same paper fits, beside no upright scrollbar: nothing is taken off its height.
    resizeTo(580, 500)
    expect(paper().style.minHeight).toBe('666px')
  })

  it('has room below what is on the page for the zoom control, the same on the screen at every zoom', async () => {
    store(warmUp())
    resizeTo(380, 500)
    open('/routines/r1/practise')
    // 64 px of the screen: 128 of the page's own at 50 %, 64 at 100 %. Never less than the page's margin of 32.
    expect(paper().style.paddingBottom).toBe('128px')
    for (const _ of [75, 100]) await userEvent.click(zoomIn())
    expect(paper().style.paddingBottom).toBe('64px')
    for (const _ of [125, 150, 175, 200]) await userEvent.click(zoomIn())
    expect(paper().style.paddingBottom).toBe('32px')
  })

  it('has what is scrolled into view kept out from under the zoom control, as the playhead is (rule H5)', () => {
    store(warmUp())
    open('/routines/r1/practise')
    expect(pageScroller().style.scrollPaddingBottom).toBe('64px')
  })

  it('is not part of the paper it lies over', () => {
    store(warmUp())
    open('/routines/r1/practise')
    expect(paper().contains(zoomControl())).toBe(false)
  })

  it('keeps its zoom from item to item, starts fitted again on every entry, and stores nothing', async () => {
    store(warmUp())
    resizeTo(380, 500)
    open('/routines/r1/practise')
    const before = everythingStored()
    await userEvent.click(zoomIn())
    expect(shownScale()).toBe('75 %')
    await tap('Next')
    expect(shownScale()).toBe('75 %')
    expect(everythingStored()).toEqual(before)
    expect({ ...sessionStorage }).toEqual({})

    await tap('Stop practising')
    await tap('Practise')
    expect(shownScale()).toBe('50 %')
  })
})

describe('the zoom control beside the list while practising', () => {
  const sidebar = () => screen.getByRole('complementary', { name: 'Exercise list' })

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
