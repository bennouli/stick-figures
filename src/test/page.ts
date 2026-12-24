import { vi } from 'vitest'

/**
 * Notes who listens to the window and the document from now on, as the modules of a page do for its whole life.
 * `close` ends that, as closing the tab does, so that a page of an earlier test hears nothing of a later one.
 */
export function openPage() {
  const spies = [vi.spyOn(window, 'addEventListener'), vi.spyOn(document, 'addEventListener')] as const
  return {
    close() {
      for (const [type, listener] of spies[0].mock.calls) window.removeEventListener(type, listener)
      for (const [type, listener] of spies[1].mock.calls) document.removeEventListener(type, listener)
      for (const spy of spies) spy.mockRestore()
    },
  }
}
