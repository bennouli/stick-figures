import 'fake-indexeddb/auto'
import { toast } from 'sonner'
import { beforeEach, vi } from 'vitest'
import { freshBrowser, TabChannel } from './tabs'

// alphaTab does not run in jsdom, so no notation can be measured there: none has a least width, and that
// is known at once. A test about least widths stands in for this module itself, with its own `vi.mock`.
vi.mock('../components/leastWidths', () => ({ useLeastWidth: () => null, forgetNotations: () => {} }))

// What jsdom lacks and the app's components need merely to mount. Each is a stand-in that does nothing;
// a test that is about one of them stubs its own with `vi.stubGlobal`.

/** Sizes are never reported: jsdom lays nothing out. */
class ResizeObserverStub implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver ??= ResizeObserverStub

/** No setting of the system is known, such as reduced motion. */
globalThis.matchMedia ??= (media) => Object.assign(new EventTarget(), { media, matches: false, onchange: null, addListener() {}, removeListener() {} })

/** Nothing scrolls: jsdom has no layout to scroll in. */
Element.prototype.scrollIntoView ??= () => {}

// The device store needs an IndexedDB and a way for tabs to hear each other. Every test gets a browser
// that has stored nothing, in IndexedDB and in localStorage, and the app's store already loaded from it.
Object.assign(globalThis, { BroadcastChannel: TabChannel })
beforeEach(freshBrowser)

// sonner keeps its notices for the whole page and shows those that are still up to whatever draws notices
// next. A test starts with none.
beforeEach(() => void toast.dismiss())

// No test reaches a network. The app asks its server in the background once a device is connected to an
// account, so by default every request fails as it does without a network, whatever a test before did. A
// test that is about a server puts the app onto one with `src/test/account.ts`.
beforeEach(() => void vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch'))))
