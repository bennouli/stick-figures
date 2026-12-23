import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, useNavigate } from 'react-router'
import { describe, expect, it } from 'vitest'
import { useConfirmLeave } from '../useConfirmLeave'

/** A page with unsaved changes and three buttons: one leaves, one saves and leaves, one saves and stays. */
function Page() {
  const leaving = useConfirmLeave(true)
  const navigate = useNavigate()
  return (
    <>
      <button onClick={() => navigate('/elsewhere')}>Leave</button>
      <button onClick={() => leaving.pass(() => navigate('/elsewhere'))}>Save and leave</button>
      <button onClick={() => leaving.pass(() => {})}>Save and stay</button>
      {leaving.asking && (
        <p role="alertdialog">
          <button onClick={leaving.stay}>Stay</button>
          <button onClick={leaving.leave}>Discard</button>
        </p>
      )}
    </>
  )
}

function open() {
  const router = createMemoryRouter(
    [
      { path: '/page', Component: Page },
      { path: '/elsewhere', element: 'Elsewhere' },
    ],
    { initialEntries: ['/page'] },
  )
  render(<RouterProvider router={router} />)
  return { path: () => router.state.location.pathname }
}

const tap = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const question = () => screen.queryByRole('alertdialog')

describe('leaving a page that has unsaved changes', () => {
  it('waits for an answer: staying keeps the page, discarding goes on', async () => {
    const { path } = open()
    await tap('Leave')
    expect(question()).toBeTruthy()
    expect(path()).toBe('/page')
    await tap('Stay')
    expect(question()).toBeNull()
    expect(path()).toBe('/page')
    await tap('Leave')
    await tap('Discard')
    expect(path()).toBe('/elsewhere')
  })

  it('is not asked about on a way off the page that is passed, as a save that then leaves', async () => {
    const { path } = open()
    await tap('Save and leave')
    expect(question()).toBeNull()
    expect(path()).toBe('/elsewhere')
  })

  it('is asked about again after a passed way that did not leave the page', async () => {
    const { path } = open()
    await tap('Save and stay')
    expect(path()).toBe('/page')
    await tap('Leave')
    expect(question()).toBeTruthy()
    expect(path()).toBe('/page')
  })
})
