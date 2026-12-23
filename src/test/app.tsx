import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import App from '../App'
import { startAgain } from './tabs'

// The whole app in a test, as the tests of the Routines tab use it. What does not run in jsdom is
// mocked by each test file itself, since `vi.mock` is hoisted in the file it stands in.

/**
 * The app opened at `url`, with the browser's back button and reload. `strict` draws it in React's strict
 * mode, as `src/start.tsx` does: there every effect runs twice when its component is first drawn.
 */
export function open(url: string, { strict = false }: { strict?: boolean } = {}) {
  const start = (entry: string) => {
    const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [entry] })
    return { router, ...render(<RouterProvider router={router} />, { reactStrictMode: strict }) }
  }
  let page = start(url)
  const path = () => page.router.state.location.pathname
  return {
    path,
    /** The user goes to another address of the app. */
    goTo: (to: string) => act(() => page.router.navigate(to)),
    back: () => act(() => page.router.navigate(-1)),
    /** The page is loaded again: the app starts anew from what is stored. Resolves once it is drawn. */
    reload: async () => {
      const here = path()
      page.unmount()
      await startAgain()
      page = start(here)
    },
  }
}

/** Taps the control with that name, once it is there. */
export const tap = async (name: string | RegExp, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))

/** The notices that are shown at this moment, as their texts. */
export const notices = () => [...document.querySelectorAll('[data-sonner-toast]')].map((notice) => notice.textContent)

/** Lets a moment pass: a notice appears a moment after it is asked for. */
export const aMoment = () => act(() => new Promise<void>((resolve) => void setTimeout(resolve, 20)))
