import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import App from '../App'
import { startAgain } from './tabs'

// The whole app in a test, as the tests of the Routines tab use it. What does not run in jsdom is
// mocked by each test file itself, since `vi.mock` is hoisted in the file it stands in.

/** The app opened at `url`, with the browser's back button and reload. */
export function open(url: string) {
  const start = (entry: string) => {
    const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [entry] })
    return { router, ...render(<RouterProvider router={router} />) }
  }
  let page = start(url)
  const path = () => page.router.state.location.pathname
  return {
    path,
    back: () => act(() => page.router.navigate(-1)),
    /** The page is loaded again: the app starts anew from what is stored. Resolves once it is drawn. */
    reload: async () => {
      const here = path()
      page.unmount()
      await startAgain()
      page = start(here)
    },
    /** Back in the history by several steps at once, as with the browser's list of pages. */
    backBy: (steps: number) => act(() => page.router.navigate(-steps)),
  }
}

/** Taps the control with that name, once it is there. */
/** The rows of the routine sheet on screen, as their text. */
export const sheetRows = () =>
  within(screen.getByRole('article'))
    .queryAllByRole('listitem')
    .map((row) => row.textContent)

export const tap = async (name: string | RegExp, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))

/** The notices that are shown at this moment, as their texts. */
export const notices = () => [...document.querySelectorAll('[data-sonner-toast]')].map((notice) => notice.textContent)

/** Lets a moment pass: a notice appears a moment after it is asked for. */
export const aMoment = () => act(() => new Promise<void>((resolve) => void setTimeout(resolve, 20)))
