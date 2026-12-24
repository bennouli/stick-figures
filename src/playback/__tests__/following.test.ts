import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DrawnLine } from '../drawnNotation'
import { Following, wayToShow } from '../following'

/** The lines of music, each 100 px high, with its staff in the middle. */
const lines = Array.from({ length: 10 }, (_, n): DrawnLine => ({ from: n * 100, to: n * 100 + 100, staff: { from: n * 100 + 30, to: n * 100 + 70 } }))
const line = (n: number) => lines[n]
const view = (from: number, to: number) => ({ from, to })

describe('wayToShow (rule H5)', () => {
  it('is nothing while the line that plays and the next one are in view', () => {
    expect(wayToShow(line(1), line(2), view(50, 350))).toBe(0)
    expect(wayToShow(line(2), undefined, view(50, 350))).toBe(0)
  })

  it('takes the line that plays to the top when the next one is not in view', () => {
    expect(wayToShow(line(2), line(3), view(0, 390))).toBe(200)
  })

  it('takes the next one to the top when that is further up, if both fit', () => {
    expect(wayToShow(line(3), line(0), view(100, 500))).toBe(-100)
    expect(wayToShow(line(3), line(0), view(100, 480))).toBe(0)
  })

  it('shows the line that plays, with as much of the next as there is room for', () => {
    expect(wayToShow(line(1), line(2), view(50, 200))).toBe(50)
  })

  it('shows at least the staff', () => {
    expect(wayToShow(line(1), line(2), view(0, 60))).toBe(130)
  })
})

// jsdom lays nothing out, so here a test does: a box of a height in an area that is scrolled in the page.

interface Layout {
  /** Where the box begins in what is scrolled. */
  at: number
  /** The height that is seen of the area, and that of all that is in it. */
  seen: number
  height: number
  scale: number
}

let layout: Layout
let area: HTMLElement
let box: HTMLElement
let following: Following
let glides: boolean
let now: number
const asked = vi.fn<(to: ScrollToOptions) => void>()

const define = (el: Element, name: string, get: () => number) => Object.defineProperty(el, name, { configurable: true, get })

beforeEach(() => {
  layout = { at: 200, seen: 316, height: 1500, scale: 1 }
  glides = true
  now = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  document.body.innerHTML = '<main style="overflow: auto"><div id="row"></div><div id="box"></div></main>'
  area = document.querySelector('main')!
  box = document.querySelector('#box')!
  define(area, 'clientHeight', () => layout.seen)
  define(area, 'scrollHeight', () => layout.height)
  define(area, 'clientWidth', () => 400)
  define(area, 'scrollWidth', () => 400 * Math.max(1, layout.scale))
  define(box, 'offsetWidth', () => 400)
  area.getBoundingClientRect = () => new DOMRect(0, 50, 400, layout.seen)
  box.getBoundingClientRect = () => new DOMRect(-area.scrollLeft, 50 + layout.at - area.scrollTop, 400 * layout.scale, 1000 * layout.scale)
  asked.mockReset()
  area.scrollTo = asked as unknown as typeof area.scrollTo
  following = new Following(box, () => glides)
})
afterEach(() => {
  following.stop()
  vi.restoreAllMocks()
})

/** The nth line plays, and the one after it is next. */
const plays = (n: number, x = 100) => following.show(line(n), line(n + 1), x)
/** The browser has scrolled the area to there. */
const isScrolledTo = (top: number) => {
  area.scrollTop = top
  area.dispatchEvent(new Event('scroll'))
}
/** The area has come to where it was last asked to go, and stays there. */
const arrives = () => {
  isScrolledTo(asked.mock.lastCall![0].top!)
  now += 2000
}
const tops = () => asked.mock.calls.map(([{ top }]) => top)

describe('following (rule H5)', () => {
  it('leaves the area alone while both lines are in it, and else takes the one that plays to the top', () => {
    layout.at = 10
    plays(0)
    expect(asked).not.toHaveBeenCalled()
    plays(2)
    // 8 px stay free above it.
    expect(asked.mock.calls).toEqual([[{ top: 202, left: 0, behavior: 'smooth' }]])
  })

  it('looks at the layout only when another line plays', () => {
    plays(0)
    const reads = vi.spyOn(box, 'getBoundingClientRect')
    for (let i = 0; i < 10; i++) plays(0, 100 + i)
    expect(reads).not.toHaveBeenCalled()
  })

  it('counts what sticks to the top over the notation as out of view (rule P13)', () => {
    const row = document.querySelector<HTMLElement>('#row')!
    row.style.cssText = 'position: sticky; top: 0'
    row.getBoundingClientRect = () => new DOMRect(0, 50, 400, 60)
    plays(1)
    expect(tops()).toEqual([200 + 100 - 60 - 8])
  })

  it('counts the scroll padding of an area as out of view, which is where something lies over it', () => {
    layout.at = 100
    // The second line ends 300 px down, of 316.
    plays(0)
    expect(asked).not.toHaveBeenCalled()
    area.style.setProperty('scroll-padding-bottom', '20px')
    following.redrawn()
    plays(0)
    expect(tops()).toEqual([92])
  })

  it('scrolls scaled paper by what is seen of it (rule H3)', () => {
    layout.scale = 0.5
    plays(6)
    expect(tops()).toEqual([200 + 300 - 8])
  })

  it('takes the playhead back into view when it leaves it sideways', () => {
    layout.scale = 2
    plays(0, 100)
    arrives()
    plays(0, 197)
    // It is 394 px to the right, and goes to 60 px from the left.
    expect(asked.mock.lastCall![0].left).toBe(334)
  })

  it('jumps instead of gliding with reduced motion (rule H4)', () => {
    glides = false
    plays(2)
    expect(asked.mock.lastCall![0].behavior).toBe('instant')
  })

  it('stops when somebody scrolls', () => {
    plays(2)
    arrives()
    isScrolledTo(100)
    plays(5)
    expect(asked).toHaveBeenCalledOnce()
  })

  it.each(['wheel', 'touchmove'])('stops when somebody scrolls while it still glides: %s', (hand) => {
    plays(2)
    isScrolledTo(50)
    box.dispatchEvent(new Event(hand, { bubbles: true }))
    plays(5)
    expect(asked).toHaveBeenCalledOnce()
  })

  it('stops also when it never arrives, since somebody took the scrollbar meanwhile', () => {
    plays(2)
    isScrolledTo(50)
    now += 2000
    plays(5)
    expect(asked).toHaveBeenCalledOnce()
  })

  it('takes its own glide for no hand, also when it is turned back on its way and runs past', () => {
    plays(2)
    for (const top of [50, 150, 250]) isScrolledTo(top)
    plays(1)
    for (const top of [asked.mock.lastCall![0].top!, 240, 295]) isScrolledTo(top)
    plays(4)
    expect(asked).toHaveBeenCalledTimes(3)
  })

  it('goes on after a change of the layout, which can scroll, too', () => {
    plays(2)
    arrives()
    layout.height = 900
    isScrolledTo(100)
    plays(2)
    expect(asked).toHaveBeenCalledTimes(2)
  })

  it('looks again after the notation was drawn anew', () => {
    layout.at = 10
    plays(0)
    layout.at = 400
    following.redrawn()
    plays(0)
    expect(tops()).toEqual([392])
  })
})
