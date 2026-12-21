import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AnalyticsChoice, AnalyticsConsent } from './AnalyticsConsent'

vi.mock('@vercel/analytics/react', () => ({ Analytics: () => <p>Analytics loaded</p> }))

const KEY = 'stick-figures.analytics-consent'
const reload = vi.fn()

function show(element: React.ReactNode) {
  const router = createMemoryRouter([{ path: '*', element }])
  render(<RouterProvider router={router} />)
}

const banner = () => screen.queryByRole('region', { name: 'Analytics consent' })
const loaded = () => screen.queryByText('Analytics loaded')

beforeEach(() => {
  localStorage.clear()
  reload.mockClear()
  vi.stubGlobal('location', { ...window.location, reload })
})

describe('AnalyticsConsent', () => {
  it('asks first and loads nothing', () => {
    show(<AnalyticsConsent />)
    expect(banner()).toBeTruthy()
    expect(loaded()).toBeNull()
  })

  it('loads analytics once allowed, and remembers it', async () => {
    show(<AnalyticsConsent />)
    await userEvent.click(screen.getByRole('button', { name: 'Allow' }))
    expect(banner()).toBeNull()
    expect(loaded()).toBeTruthy()
    expect(localStorage.getItem(KEY)).toBe('granted')
  })

  it('stays silent once declined', async () => {
    show(<AnalyticsConsent />)
    await userEvent.click(screen.getByRole('button', { name: 'No thanks' }))
    expect(banner()).toBeNull()
    expect(loaded()).toBeNull()
  })
})

describe('AnalyticsChoice', () => {
  it('withdrawing consent stops analytics and reloads the page', async () => {
    const consent = 'granted'
    localStorage.setItem(KEY, consent)
    show(
      <>
        <AnalyticsConsent />
        <AnalyticsChoice lang="en" />
      </>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw consent' }))
    expect(localStorage.getItem(KEY)).toBe('denied')
    expect(reload).toHaveBeenCalled()
  })

  it('withdrawing consent in another tab reloads this one', () => {
    const consent = 'granted'
    localStorage.setItem(KEY, consent)
    show(<AnalyticsConsent />)
    localStorage.setItem(KEY, 'denied')
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, oldValue: 'granted', newValue: 'denied' }))
    expect(reload).toHaveBeenCalled()
  })

  it('clearing storage in another tab reloads this one', () => {
    const consent = 'granted'
    localStorage.setItem(KEY, consent)
    show(<AnalyticsConsent />)
    localStorage.clear()
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(reload).toHaveBeenCalled()
  })

  it('withdrawing in another tab after allowing here reloads this one', async () => {
    show(<AnalyticsConsent />)
    await userEvent.click(screen.getByRole('button', { name: 'Allow' }))
    localStorage.setItem(KEY, 'denied')
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
    expect(reload).toHaveBeenCalled()
  })

  it('allows from the privacy policy without a reload', async () => {
    show(
      <>
        <AnalyticsConsent />
        <AnalyticsChoice lang="de" />
      </>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Erlauben' }))
    expect(loaded()).toBeTruthy()
    expect(reload).not.toHaveBeenCalled()
  })
})
