import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { open, tap } from '../test/app'
import { resizeTo, sizesChanged, watchSizes } from '../test/room'
import { everythingStored, store, warmUpOfTwo as warmUp } from '../test/routines'
import { drawnAt, keptClearOnTheRight, pageBox, pageOnScreenIs, scaledPage, shownScale, texts, zoomIn, zoomOut } from '../test/zoom'

// The routine sheet's scale in the read view and in edit state, inside the app: Fit to screen, the zoom
// control and its selector.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

beforeEach(() => {
  localStorage.clear()
  watchSizes()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** The selector's choices as their texts, and those of them that are marked as the current one. */
const choices = async () => texts(within(await screen.findByRole('menu')).getAllByRole('menuitemradio'))
const marked = async () => texts(within(await screen.findByRole('menu')).getAllByRole('menuitemradio', { checked: true }))

// One A4 page of the sheet is 760 × 1074.86 px at full size.
/** A room in which the page fits at 87 %: the height decides, 936 / 1074.86. */
const FITS_AT_87 = [1132, 936] as const

describe.each([
  ['the read view', '/routines/r1'],
  ['edit state', '/routines/r1/edit'],
])('the routine sheet in %s', (_, url) => {
  it('is drawn at Fit to screen on entering: the largest scale at which one page fits the room', () => {
    store(warmUp())
    // 600 / 1074.86 = 0.558: the page is as high as the room, and narrower.
    resizeTo(1132, 600)
    open(url)
    expect(shownScale()).toBe('56 %')
  })

  it('follows the room while at Fit to screen', () => {
    store(warmUp())
    resizeTo(1132, 600)
    open(url)
    // Upright: 772 / 760 would be 102 %, but 1000 / 1074.86 = 93 % is what the height allows.
    resizeTo(772, 1000)
    expect(shownScale()).toBe('93 %')
    // Narrower than the page is wide: the width decides.
    resizeTo(380, 1000)
    expect(shownScale()).toBe('50 %')
  })

  it('+ and − go from a fit of 87 % to the next level: 100 % above, 75 % below', async () => {
    store(warmUp())
    resizeTo(FITS_AT_87[0], FITS_AT_87[1])
    open(url)
    expect(shownScale()).toBe('87 %')
    await userEvent.click(zoomIn())
    expect(shownScale()).toBe('100 %')
    await userEvent.click(zoomIn())
    expect(shownScale()).toBe('125 %')
  })

  it('− goes from a fit of 87 % to 75 %, and on to 50 %', async () => {
    store(warmUp())
    resizeTo(FITS_AT_87[0], FITS_AT_87[1])
    open(url)
    await userEvent.click(zoomOut())
    expect(shownScale()).toBe('75 %')
    await userEvent.click(zoomOut())
    expect(shownScale()).toBe('50 %')
  })

  it('+ is disabled at 200 % and − at 25 %', async () => {
    store(warmUp())
    resizeTo(1132, 600)
    open(url)
    // From a fit of 56 %: 75, 100, 125, 150, 175, 200.
    for (const level of [75, 100, 125, 150, 175, 200]) {
      expect(zoomIn().disabled).toBe(false)
      await userEvent.click(zoomIn())
      expect(shownScale()).toBe(`${level} %`)
    }
    expect(zoomIn().disabled).toBe(true)
    expect(zoomOut().disabled).toBe(false)

    for (const level of [175, 150, 125, 100, 75, 50, 25]) {
      expect(zoomOut().disabled).toBe(false)
      await userEvent.click(zoomOut())
      expect(shownScale()).toBe(`${level} %`)
    }
    expect(zoomOut().disabled).toBe(true)
    expect(zoomIn().disabled).toBe(false)
  })

  it('a fit beyond the levels has only the step back towards them', async () => {
    store(warmUp())
    // A room far larger than the page: 2400 / 1074.86 = 223 %.
    resizeTo(2512, 2400)
    open(url)
    expect(shownScale()).toBe('223 %')
    expect(zoomIn().disabled).toBe(true)
    // And one far smaller: 200 / 1074.86 = 19 %.
    resizeTo(300, 200)
    expect(shownScale()).toBe('19 %')
    expect(zoomOut().disabled).toBe(true)
    await userEvent.click(zoomIn())
    expect(shownScale()).toBe('25 %')
  })

  it('keeps a level when the room changes', async () => {
    store(warmUp())
    resizeTo(1132, 600)
    open(url)
    await userEvent.click(zoomIn())
    expect(shownScale()).toBe('75 %')
    resizeTo(772, 1000)
    expect(shownScale()).toBe('75 %')
  })

  it('tapping the scale opens a selector with Fit to screen and the levels, and the current choice is marked', async () => {
    store(warmUp())
    resizeTo(1132, 600)
    open(url)
    await tap(/^Zoom 56 %, change$/)
    expect(await choices()).toEqual(['Fit to screen', '25 %', '50 %', '75 %', '100 %', '125 %', '150 %', '175 %', '200 %'])
    expect(await marked()).toEqual(['Fit to screen'])

    await tap(/^150\s%$/, 'menuitemradio')
    expect(shownScale()).toBe('150 %')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())

    await tap(/^Zoom 150 %, change$/)
    expect(await marked()).toEqual(['150 %'])
  })

  it('Fit to screen in the selector goes back to following the room', async () => {
    store(warmUp())
    resizeTo(1132, 600)
    open(url)
    await userEvent.click(zoomIn())
    await tap(/^Zoom 75 %, change$/)
    expect(await marked()).toEqual(['75 %'])
    await tap('Fit to screen', 'menuitemradio')
    expect(shownScale()).toBe('56 %')
    resizeTo(772, 1000)
    expect(shownScale()).toBe('93 %')
  })

  it('is at full size, and still at Fit to screen, where nothing is laid out and the room has no size', async () => {
    store(warmUp())
    open(url)
    expect(shownScale()).toBe('100 %')
    await tap(/^Zoom 100 %, change$/)
    expect(await marked()).toEqual(['Fit to screen'])
  })

  it('draws the sheet at the scale shown', async () => {
    store(warmUp())
    resizeTo(FITS_AT_87[0], FITS_AT_87[1])
    open(url)
    expect(drawnAt()).toBe('0.87')
    await userEvent.click(zoomIn())
    expect(drawnAt()).toBe('1')
    await userEvent.click(zoomIn())
    expect(drawnAt()).toBe('1.25')
  })

  it('scales the sheet as a whole and does not zoom it: WebKit draws no zoomed text smaller than 9 px, so names and notes would not shrink with the notation', () => {
    store(warmUp())
    // 300 / 1074.86 = 28 %: text of 14 px would be under 4 px on screen.
    resizeTo(1132, 300)
    open(url)
    expect(scaledPage().style.transform).toBe('scale(0.279)')
    expect(scaledPage().style.zoom).toBe('')
    // Laid out at its full width, whatever the scale.
    expect(scaledPage().style.width).toBe('760px')
  })

  it('takes the room of the scaled sheet in its area: as wide as the sheet is at that scale, and as high as the sheet is on screen', async () => {
    store(warmUp())
    pageOnScreenIs(2100)
    // The width decides: 380 / 760 = 50 %.
    resizeTo(380, 1000)
    open(url)
    expect(pageBox().style.width).toBe('380px')
    expect(pageBox().style.height).toBe('2100px')
    // At another scale the sheet has another height on screen, and other notes below it: read again.
    pageOnScreenIs(3150)
    await userEvent.click(zoomIn())
    expect(pageBox().style.width).toBe('570px')
    expect(pageBox().style.height).toBe('3150px')
  })

  it('follows the height of the sheet when that changes with nothing drawn again here, as when a notation is drawn', () => {
    store(warmUp())
    pageOnScreenIs(540)
    resizeTo(380, 1000)
    open(url)
    expect(pageBox().style.height).toBe('540px')
    pageOnScreenIs(2100)
    sizesChanged()
    expect(pageBox().style.height).toBe('2100px')
  })

  it('has room below what is on the sheet for the zoom control, the same on the screen at every zoom', async () => {
    store(warmUp())
    open(url)
    const sheet = () => screen.getByRole('article')
    // 64 px of the screen at full size; 128 of the sheet's own at 50 %; never less than the sheet's margin of 32.
    expect(sheet().style.paddingBottom).toBe('64px')
    for (const _ of [75, 50]) await userEvent.click(zoomOut())
    expect(sheet().style.paddingBottom).toBe('128px')
    for (const _ of [75, 100, 125, 150, 175, 200]) await userEvent.click(zoomIn())
    expect(sheet().style.paddingBottom).toBe('32px')
  })
})

describe('the scale of the routine sheet', () => {
  it('is not kept: the read view and edit state each start at Fit to screen on every entry, and nothing is stored', async () => {
    store(warmUp())
    resizeTo(1132, 600)
    open('/routines/r1')
    const before = everythingStored()
    await userEvent.click(zoomIn())
    expect(shownScale()).toBe('75 %')

    await tap('Edit')
    expect(shownScale()).toBe('56 %')
    await userEvent.click(zoomOut())
    expect(shownScale()).toBe('50 %')
    expect(everythingStored()).toEqual(before)
    expect({ ...sessionStorage }).toEqual({})

    await tap('Cancel')
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeTruthy()
    expect(shownScale()).toBe('56 %')
    await tap('Edit')
    expect(shownScale()).toBe('56 %')
  })
})

describe('the zoom control beside the sidebar in edit state', () => {
  const sidebar = () => screen.getByRole('complementary', { name: 'Exercise list' })

  it('stays clear of the sidebar that floats over the paper, and returns to the corner when it stands or is hidden', async () => {
    store(warmUp())
    // Wide enough for the 448 px sidebar to stand beside the paper.
    resizeTo(1132, 600)
    open('/routines/r1/edit')
    expect(sidebar().getAttribute('data-placement')).toBe('standing')
    expect(keptClearOnTheRight()).toBe(12)

    resizeTo(772, 1000)
    expect(sidebar().getAttribute('data-placement')).toBe('floating')
    expect(keptClearOnTheRight()).toBe(448 + 12)

    await tap('Hide list')
    expect(keptClearOnTheRight()).toBe(12)
  })
})
