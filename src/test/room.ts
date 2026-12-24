import { act } from '@testing-library/react'
import { vi } from 'vitest'

// The room the screen has. jsdom lays nothing out, so a test says it: every element reports this size as
// its own, and whoever watches a size is told when it changes.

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

/**
 * Before each test that says how much room there is: no room yet, and sizes are reported from `resizeTo`.
 * The test file undoes it after each test with `vi.unstubAllGlobals()` and `vi.restoreAllMocks()`.
 */
export function watchSizes() {
  room = { width: 0, height: 0 }
  watchers.clear()
  vi.stubGlobal('ResizeObserver', WatchedSize)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => room.width)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => room.height)
}

/** Tells whoever watches a size that sizes have changed, as when something on a page grew. */
export const sizesChanged = () =>
  act(() => {
    for (const changed of watchers) changed()
  })

/** The room becomes this size. Before the app is opened, it is the size the app starts in. */
export const resizeTo = (width: number, height = 0) => {
  room = { width, height }
  return sizesChanged()
}

/** What a 1180 px and a 820 px wide window leave between the page's paddings. */
export const LANDSCAPE = 1132
export const PORTRAIT = 772
