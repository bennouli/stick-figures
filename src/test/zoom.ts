import { screen, within } from '@testing-library/react'
import { vi } from 'vitest'

// A page in its viewer and the zoom control over it, as the routine sheet and the practising paper both have them.

export const zoomControl = () => screen.getByRole('group', { name: 'Zoom' })
/** The scale the zoom control shows, such as "87 %". */
export const shownScale = () =>
  within(zoomControl())
    .getByRole('button', { name: /^Zoom \d+ %, change$/ })
    .textContent?.replace(/\s/g, ' ')
export const zoomOut = () => within(zoomControl()).getByRole<HTMLButtonElement>('button', { name: 'Zoom out' })
export const zoomIn = () => within(zoomControl()).getByRole<HTMLButtonElement>('button', { name: 'Zoom in' })
/** The texts of elements, such as the selector's choices, with every kind of space as a plain one. */
export const texts = (items: HTMLElement[]) => items.map((item) => item.textContent?.replace(/\s/g, ' '))
/** The area the page is scrolled in. */
export const pageScroller = () => screen.getByRole('article').closest<HTMLElement>('.overflow-auto')!
/** The page as it is scaled: what is laid out at full size and drawn at a scale. */
export const scaledPage = () => screen.getByRole('article').parentElement!
/** The scale the page is drawn at. */
export const drawnAt = () => /^scale\((.+)\)$/.exec(scaledPage().style.transform)?.[1]
/** The box that takes the scaled page's room in the area. */
export const pageBox = () => scaledPage().parentElement!
/**
 * How high the scaled page is on screen from now on, in px: jsdom lays nothing out, so a test says it.
 * Whoever watches the page's size learns of it with `sizesChanged`. The test file undoes it after each
 * test with `vi.restoreAllMocks()`.
 */
export function pageOnScreenIs(height: number) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return this.firstElementChild?.tagName === 'ARTICLE' ? new DOMRect(0, 0, 0, height) : new DOMRect()
  })
}
/** How many px at the right edge of the paper's area the zoom control stays out of. */
export const keptClearOnTheRight = () => parseFloat(zoomControl().parentElement!.style.paddingRight)
