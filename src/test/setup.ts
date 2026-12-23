import { vi } from 'vitest'

// alphaTab does not run in jsdom, so no notation can be measured there: none has a least width, and that
// is known at once. A test about least widths stands in for this module itself, with its own `vi.mock`.
vi.mock('../components/leastWidths', () => ({ useLeastWidth: () => null }))

// What jsdom lacks and the app's components need merely to mount. Each is a stand-in that does nothing;
// a test that is about one of them stubs its own with `vi.stubGlobal`.

/** Sizes are never reported: jsdom lays nothing out. */
class ResizeObserverStub implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver ??= ResizeObserverStub

/** Nothing scrolls: jsdom has no layout to scroll in. */
Element.prototype.scrollIntoView ??= () => {}
