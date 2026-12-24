import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import App from '../App'
import { startAgain } from './tabs'

// The whole app in a test. What does not run in jsdom is mocked by each test file itself, since `vi.mock`
// is hoisted in the file it stands in.

/**
 * The app opened at `url`, with the browser's back and forward buttons, its reload and its address bar.
 * `strict` draws it in React's strict mode, as `src/start.tsx` does: there every effect runs twice when its
 * component is first drawn.
 */
export function open(url = '/', { strict = false }: { strict?: boolean } = {}) {
  const start = (entry: string) => {
    const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [entry] })
    return { router, ...render(<RouterProvider router={router} />, { reactStrictMode: strict }) }
  }
  let page = start(url)
  const path = () => page.router.state.location.pathname
  /** The path and what follows it after a question mark. */
  const address = () => path() + page.router.state.location.search
  return {
    path,
    address,
    /** The user goes to another address of the app. */
    goTo: (to: string) => act(() => page.router.navigate(to)),
    back: () => act(() => page.router.navigate(-1)),
    forward: () => act(() => page.router.navigate(1)),
    /** The page is loaded again: the app starts anew from what is stored. Resolves once it is drawn. */
    reload: async () => {
      const here = address()
      page.unmount()
      await startAgain()
      page = start(here)
    },
    /** Back in the history by several steps at once, as with the browser's list of pages. */
    backBy: (steps: number) => act(() => page.router.navigate(-steps)),
  }
}

/** The rows of the routine sheet on screen, as their text. */
export const sheetRows = () =>
  within(screen.getByRole('article'))
    .queryAllByRole('listitem')
    .map((row) => row.textContent)

/** Taps the control with that name, once it is there. */
export const tap = async (name: string | RegExp, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))
/** The button with that name. */
export const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
/** Whether the switch with that name is on, as assistive technology is told it: 'true' or 'false'. */
export const isPressed = (name: string) => button(name).getAttribute('aria-pressed')
/** The heading with that name, once it is there. */
export const heading = (name: string) => screen.findByRole('heading', { name })

/** The notices that are shown at this moment, as their texts. */
export const notices = () => [...document.querySelectorAll('[data-sonner-toast]')].map((notice) => notice.textContent)

/** Lets a moment pass: a notice appears a moment after it is asked for. */
export const aMoment = () => act(() => new Promise<void>((resolve) => void setTimeout(resolve, 20)))
