import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@vercel/analytics/react', () => ({ Analytics: () => <p>Analytics loaded</p> }))

const KEY = 'stick-figures.analytics-consent'
const reload = vi.fn()

/** The consent components as a freshly loaded tab has them; the store keeps per-tab state. */
async function openTab() {
  vi.resetModules()
  return import('./AnalyticsConsent')
}

function show(element: ReactNode) {
  const router = createMemoryRouter([{ path: '*', element }])
  render(<RouterProvider router={router} />)
}

const banner = () => screen.queryByRole('region', { name: 'Analytics consent' })
const loaded = () => screen.queryByText('Analytics loaded')
const storageEvent = (key: string | null) => window.dispatchEvent(new StorageEvent('storage', { key }))

beforeEach(() => {
  localStorage.clear()
  reload.mockClear()
  vi.stubGlobal('location', { ...window.location, reload })
})

describe('AnalyticsConsent', () => {
  it('asks first and loads nothing', async () => {
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    expect(banner()).toBeTruthy()
    expect(loaded()).toBeNull()
  })

  it('loads analytics once allowed, and remembers it', async () => {
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    await userEvent.click(screen.getByRole('button', { name: 'Allow' }))
    expect(banner()).toBeNull()
    expect(loaded()).toBeTruthy()
    expect(localStorage.getItem(KEY)).toBe('granted')
  })

  it('stays silent once declined', async () => {
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    await userEvent.click(screen.getByRole('button', { name: 'No thanks' }))
    expect(banner()).toBeNull()
    expect(loaded()).toBeNull()
    expect(reload).not.toHaveBeenCalled()
  })
})

describe('withdrawing consent reloads a tab that runs analytics', () => {
  const granted = 'granted'

  it('from the privacy policy', async () => {
    localStorage.setItem(KEY, granted)
    const { AnalyticsConsent, AnalyticsChoice } = await openTab()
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

  it('from another tab', async () => {
    localStorage.setItem(KEY, granted)
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    localStorage.setItem(KEY, 'denied')
    storageEvent(KEY)
    expect(reload).toHaveBeenCalled()
  })

  it('from another tab that cleared storage', async () => {
    localStorage.setItem(KEY, granted)
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    localStorage.clear()
    storageEvent(null)
    expect(reload).toHaveBeenCalled()
  })

  it('from another tab, after allowing here', async () => {
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    await userEvent.click(screen.getByRole('button', { name: 'Allow' }))
    localStorage.setItem(KEY, 'denied')
    storageEvent(KEY)
    expect(reload).toHaveBeenCalled()
  })

  it('from another tab, when a view mounts before the event arrives', async () => {
    localStorage.setItem(KEY, granted)
    const { AnalyticsConsent, AnalyticsChoice } = await openTab()
    show(<AnalyticsConsent />)
    localStorage.setItem(KEY, 'denied')
    show(<AnalyticsChoice lang="en" />)
    storageEvent(KEY)
    expect(reload).toHaveBeenCalled()
  })
})

describe('AnalyticsChoice', () => {
  it('allows from the privacy policy without a reload', async () => {
    const { AnalyticsConsent, AnalyticsChoice } = await openTab()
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
