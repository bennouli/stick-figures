import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../Beacon', () => ({ Beacon: () => <p>Analytics loaded</p> }))

const KEY = 'stick-figures.analytics-consent.cloudflare'
const OLD_KEY = 'stick-figures.analytics-consent'
const reload = vi.fn()

/** The consent components as a freshly loaded tab has them; the store keeps per-tab state. */
async function openTab() {
  vi.resetModules()
  return import('../AnalyticsConsent')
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

describe('AnalyticsConsent hidden, while a screen takes the whole display', () => {
  it('does not show the question, and loads nothing', async () => {
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent hidden />)
    expect(banner()).toBeNull()
    expect(loaded()).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('keeps analytics loaded once allowed', async () => {
    localStorage.setItem(KEY, 'granted')
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent hidden />)
    expect(banner()).toBeNull()
    expect(loaded()).toBeTruthy()
  })

  it('stays silent once declined', async () => {
    localStorage.setItem(KEY, 'denied')
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent hidden />)
    expect(banner()).toBeNull()
    expect(loaded()).toBeNull()
  })

  it('still reloads the tab when consent is withdrawn from another tab', async () => {
    localStorage.setItem(KEY, 'granted')
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent hidden />)
    localStorage.setItem(KEY, 'denied')
    storageEvent(KEY)
    expect(reload).toHaveBeenCalled()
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

describe('an answer given about the previous analytics provider', () => {
  it('does not count as consent: the visitor is asked again and nothing loads', async () => {
    localStorage.setItem(OLD_KEY, 'granted')
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    expect(banner()).toBeTruthy()
    expect(loaded()).toBeNull()
    expect(localStorage.getItem(OLD_KEY)).toBeNull()
  })

  it('carries over when it was a refusal', async () => {
    localStorage.setItem(OLD_KEY, 'denied')
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    expect(banner()).toBeNull()
    expect(loaded()).toBeNull()
    expect(localStorage.getItem(KEY)).toBe('denied')
  })
})
