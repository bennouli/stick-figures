import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import App from '../App'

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
    /** Resolves once the app is drawn again. */
    reload: async () => {
      const here = path()
      page.unmount()
      page = start(here)
    },
  }
}

/** Taps the control with that name, once it is there. */
export const tap = async (name: string | RegExp, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))
