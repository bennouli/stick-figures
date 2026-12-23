import { screen, within } from '@testing-library/react'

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
/** The scale the page is drawn at. */
export const drawnAt = () => screen.getByRole('article').parentElement!.style.zoom
/** How many px at the right edge of the paper's area the zoom control stays out of. */
export const keptClearOnTheRight = () => parseFloat(zoomControl().parentElement!.style.paddingRight)
