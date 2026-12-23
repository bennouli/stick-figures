import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import App from '../App'

// The whole app in a test. What does not run in jsdom is mocked by each test file itself, since `vi.mock`
// is hoisted in the file it stands in.

/** The app opened at `url`, with the browser's back and forward buttons, its reload and its address bar. */
export function open(url = '/') {
  const start = (entry: string) => {
    const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [entry] })
    return { router, ...render(<RouterProvider router={router} />) }
  }
  let page = start(url)
  const path = () => page.router.state.location.pathname
  /** The path and what follows it after a question mark. */
  const address = () => path() + page.router.state.location.search
  return {
    path,
    address,
    back: () => act(() => page.router.navigate(-1)),
    forward: () => act(() => page.router.navigate(1)),
    reload: () => {
      const here = address()
      page.unmount()
      page = start(here)
    },
  }
}

/** Taps the control with that name, once it is there. */
export const tap = async (name: string | RegExp, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))
/** The button with that name. */
export const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
/** The heading with that name, once it is there. */
export const heading = (name: string) => screen.findByRole('heading', { name })
