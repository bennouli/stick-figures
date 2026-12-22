import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { Routine, RoutineItem } from './routines/model'

// The routine sheet's scale in the read view and in edit state, inside the app: Fit to screen, the zoom
// control and its selector.
vi.mock('./components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('./editor/SheetEditor', () => ({ default: () => null }))

const ROUTINES = 'stick-figures.routines'
const store = (...routines: Routine[]) => localStorage.setItem(ROUTINES, JSON.stringify(routines))
const routine = (id: string, name: string, ...items: RoutineItem[]): Routine => ({ id, name, items })
const warmUp = () => routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }, { id: 'i2', exerciseId: 'rock-8ths', tempo: 80 })

/**
 * The room the screen has. jsdom lays nothing out, so the test says it: every element reports this
 * size as its own, and `resizeTo` tells whoever watches a size.
 */
let room = { width: 0, height: 0 }
const watchers = new Set<() => void>()
class WatchedSize implements ResizeObserver {
  private watched = new Set<Element>()
  private changed: () => void
  constructor(callback: ResizeObserverCallback) {
    const entry = (target: Element) => ({ target, contentRect: { ...room } }) as ResizeObserverEntry
    this.changed = () => callback([...this.watched].map(entry), this)
  }
  observe(target: Element) {
    this.watched.add(target)
    watchers.add(this.changed)
  }
  unobserve(target: Element) {
    this.watched.delete(target)
  }
  disconnect() {
    watchers.delete(this.changed)
  }
}
const resizeTo = (width: number, height: number) =>
  act(() => {
    room = { width, height }
    for (const changed of watchers) changed()
  })

beforeEach(() => {
  localStorage.clear()
  room = { width: 0, height: 0 }
  watchers.clear()
  vi.stubGlobal('ResizeObserver', WatchedSize)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => room.width)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => room.height)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function open(url: string) {
  const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [url] })
  render(<RouterProvider router={router} />)
}

const tap = async (name: string | RegExp, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))
const zoom = () => screen.getByRole('group', { name: 'Zoom' })
/** The scale the zoom control shows, such as "87 %". */
const shown = () =>
  within(zoom())
    .getByRole('button', { name: /^Zoom \d+ %, change$/ })
    .textContent?.replace(/\s/g, ' ')
const zoomOut = () => within(zoom()).getByRole<HTMLButtonElement>('button', { name: 'Zoom out' })
const zoomIn = () => within(zoom()).getByRole<HTMLButtonElement>('button', { name: 'Zoom in' })

/** The selector's choices as their texts, and those of them that are marked as the current one. */
const choiceTexts = (items: HTMLElement[]) => items.map((item) => item.textContent?.replace(/\s/g, ' '))
const choices = async () => choiceTexts(within(await screen.findByRole('menu')).getAllByRole('menuitemradio'))
const marked = async () => choiceTexts(within(await screen.findByRole('menu')).getAllByRole('menuitemradio', { checked: true }))

/** The scale the sheet is drawn at. */
const drawnAt = () => screen.getByRole('article').parentElement!.style.zoom
/** How many px at the right edge of the paper's area the zoom control stays out of. */
const keptClearOnTheRight = () => parseFloat(zoom().parentElement!.style.paddingRight)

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
    room = { width: 1132, height: 600 }
    open(url)
    expect(shown()).toBe('56 %')
  })

  it('follows the room while at Fit to screen', () => {
    store(warmUp())
    room = { width: 1132, height: 600 }
    open(url)
    // Upright: 772 / 760 would be 102 %, but 1000 / 1074.86 = 93 % is what the height allows.
    resizeTo(772, 1000)
    expect(shown()).toBe('93 %')
    // Narrower than the page is wide: the width decides.
    resizeTo(380, 1000)
    expect(shown()).toBe('50 %')
  })

  it('+ and − go from a fit of 87 % to the next level: 100 % above, 75 % below', async () => {
    store(warmUp())
    room = { width: FITS_AT_87[0], height: FITS_AT_87[1] }
    open(url)
    expect(shown()).toBe('87 %')
    await userEvent.click(zoomIn())
    expect(shown()).toBe('100 %')
    await userEvent.click(zoomIn())
    expect(shown()).toBe('125 %')
  })

  it('− goes from a fit of 87 % to 75 %, and on to 50 %', async () => {
    store(warmUp())
    room = { width: FITS_AT_87[0], height: FITS_AT_87[1] }
    open(url)
    await userEvent.click(zoomOut())
    expect(shown()).toBe('75 %')
    await userEvent.click(zoomOut())
    expect(shown()).toBe('50 %')
  })

  it('+ is disabled at 200 % and − at 25 %', async () => {
    store(warmUp())
    room = { width: 1132, height: 600 }
    open(url)
    // From a fit of 56 %: 75, 100, 125, 150, 175, 200.
    for (const level of [75, 100, 125, 150, 175, 200]) {
      expect(zoomIn().disabled).toBe(false)
      await userEvent.click(zoomIn())
      expect(shown()).toBe(`${level} %`)
    }
    expect(zoomIn().disabled).toBe(true)
    expect(zoomOut().disabled).toBe(false)

    for (const level of [175, 150, 125, 100, 75, 50, 25]) {
      expect(zoomOut().disabled).toBe(false)
      await userEvent.click(zoomOut())
      expect(shown()).toBe(`${level} %`)
    }
    expect(zoomOut().disabled).toBe(true)
    expect(zoomIn().disabled).toBe(false)
  })

  it('a fit beyond the levels has only the step back towards them', async () => {
    store(warmUp())
    // A room far larger than the page: 2400 / 1074.86 = 223 %.
    room = { width: 2512, height: 2400 }
    open(url)
    expect(shown()).toBe('223 %')
    expect(zoomIn().disabled).toBe(true)
    // And one far smaller: 200 / 1074.86 = 19 %.
    resizeTo(300, 200)
    expect(shown()).toBe('19 %')
    expect(zoomOut().disabled).toBe(true)
    await userEvent.click(zoomIn())
    expect(shown()).toBe('25 %')
  })

  it('keeps a level when the room changes', async () => {
    store(warmUp())
    room = { width: 1132, height: 600 }
    open(url)
    await userEvent.click(zoomIn())
    expect(shown()).toBe('75 %')
    resizeTo(772, 1000)
    expect(shown()).toBe('75 %')
  })

  it('tapping the scale opens a selector with Fit to screen and the levels, and the current choice is marked', async () => {
    store(warmUp())
    room = { width: 1132, height: 600 }
    open(url)
    await tap(/^Zoom 56 %, change$/)
    expect(await choices()).toEqual(['Fit to screen', '25 %', '50 %', '75 %', '100 %', '125 %', '150 %', '175 %', '200 %'])
    expect(await marked()).toEqual(['Fit to screen'])

    await tap(/^150\s%$/, 'menuitemradio')
    expect(shown()).toBe('150 %')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())

    await tap(/^Zoom 150 %, change$/)
    expect(await marked()).toEqual(['150 %'])
  })

  it('Fit to screen in the selector goes back to following the room', async () => {
    store(warmUp())
    room = { width: 1132, height: 600 }
    open(url)
    await userEvent.click(zoomIn())
    await tap(/^Zoom 75 %, change$/)
    expect(await marked()).toEqual(['75 %'])
    await tap('Fit to screen', 'menuitemradio')
    expect(shown()).toBe('56 %')
    resizeTo(772, 1000)
    expect(shown()).toBe('93 %')
  })

  it('is at full size, and still at Fit to screen, where nothing is laid out and the room has no size', async () => {
    store(warmUp())
    open(url)
    expect(shown()).toBe('100 %')
    await tap(/^Zoom 100 %, change$/)
    expect(await marked()).toEqual(['Fit to screen'])
  })

  it('draws the sheet at the scale shown', async () => {
    store(warmUp())
    room = { width: FITS_AT_87[0], height: FITS_AT_87[1] }
    open(url)
    expect(drawnAt()).toBe('0.87')
    await userEvent.click(zoomIn())
    expect(drawnAt()).toBe('1')
    await userEvent.click(zoomIn())
    expect(drawnAt()).toBe('1.25')
  })
})

describe('the scale of the routine sheet', () => {
  it('is not kept: the read view and edit state each start at Fit to screen on every entry, and nothing is stored', async () => {
    store(warmUp())
    room = { width: 1132, height: 600 }
    open('/routines/r1')
    const before = { ...localStorage }
    await userEvent.click(zoomIn())
    expect(shown()).toBe('75 %')

    await tap('Edit')
    expect(shown()).toBe('56 %')
    await userEvent.click(zoomOut())
    expect(shown()).toBe('50 %')
    expect({ ...localStorage }).toEqual(before)
    expect({ ...sessionStorage }).toEqual({})

    await tap('Cancel')
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeTruthy()
    expect(shown()).toBe('56 %')
    await tap('Edit')
    expect(shown()).toBe('56 %')
  })
})

describe('the zoom control beside the sidebar in edit state', () => {
  const sidebar = () => screen.getByRole('complementary', { name: 'Exercise list' })

  it('stays clear of the sidebar that floats over the paper, and returns to the corner when it stands or is hidden', async () => {
    store(warmUp())
    // Wide enough for the 448 px sidebar to stand beside the paper.
    room = { width: 1132, height: 600 }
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
