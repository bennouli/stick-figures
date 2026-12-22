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
