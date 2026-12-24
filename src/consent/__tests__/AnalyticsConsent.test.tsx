import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openPage } from '../../test/page'

vi.mock('../Beacon', () => ({ Beacon: () => <p>Analytics loaded</p> }))

const KEY = 'stick-figures.analytics-consent.cloudflare'
const OLD_KEY = 'stick-figures.analytics-consent'
const reload = vi.fn()

/** What the tabs opened so far still listen to: closing a tab ends that. */
let page: ReturnType<typeof openPage> | undefined

/** The consent components as a freshly loaded tab has them; the store keeps per-tab state. */
async function openTab() {
  vi.resetModules()
  page = openPage()
  return import('../AnalyticsConsent')
}

afterEach(() => {
  cleanup()
  page?.close()
})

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

describe('a tab that runs analytics and hears of a withdrawal', () => {
  const withdrawnElsewhere = () => {
    localStorage.setItem(KEY, 'denied')
    storageEvent(KEY)
  }
  const shown = (visibilityState: 'visible' | 'hidden') => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visibilityState)
    document.dispatchEvent(new Event('visibilitychange'))
  }
  /** A tab that runs analytics, with a page whose unsaved changes the test makes and saves. */
  async function withChanges() {
    localStorage.setItem(KEY, 'granted')
    const { AnalyticsConsent } = await openTab()
    const { useConfirmLeave } = await import('../../lib/useConfirmLeave')
    const Page = ({ changed }: { changed: boolean }) => {
      useConfirmLeave(changed)
      return <AnalyticsConsent />
    }
    const at = (changed: boolean) => <RouterProvider router={createMemoryRouter([{ path: '*', element: <Page changed={changed} /> }])} />
    const { rerender, unmount } = render(at(true))
    return { saved: () => rerender(at(false)), unmount }
  }
  const aMoment = () => act(() => new Promise((resolve) => setTimeout(resolve, 5)))

  afterEach(() => vi.restoreAllMocks())

  it('reloads also when nothing of the consent is on the screen, as on the error page', async () => {
    localStorage.setItem(KEY, 'granted')
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    cleanup()
    withdrawnElsewhere()
    expect(reload).toHaveBeenCalled()
  })

  it.each(['visible', 'hidden'] as const)('reloads when it missed that and becomes %s', async (state) => {
    localStorage.setItem(KEY, 'granted')
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    localStorage.setItem(KEY, 'denied')
    shown(state)
    expect(reload).toHaveBeenCalled()
  })

  it('reloads when it missed that and the browser shows the page again that it had kept', async () => {
    localStorage.setItem(KEY, 'granted')
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    localStorage.setItem(KEY, 'denied')
    window.dispatchEvent(new Event('pageshow'))
    expect(reload).toHaveBeenCalled()
  })

  it('does not reload while there are unsaved changes, however often it is hidden and shown, and does once they are gone', async () => {
    const { saved } = await withChanges()
    act(withdrawnElsewhere)
    act(() => shown('hidden'))
    act(() => shown('visible'))
    await aMoment()
    expect(reload).not.toHaveBeenCalled()
    // It asks for nothing more, and it does not load the script anew.
    expect(loaded()).toBeNull()

    saved()
    await aMoment()
    expect(reload).toHaveBeenCalled()
  })

  it('reloads once the page with the changes is gone', async () => {
    const { unmount } = await withChanges()
    act(withdrawnElsewhere)
    unmount()
    await aMoment()
    expect(reload).toHaveBeenCalled()
  })

  it('goes on when the visitor allows it again before that', async () => {
    const { saved } = await withChanges()
    act(withdrawnElsewhere)
    localStorage.setItem(KEY, 'granted')
    act(() => storageEvent(KEY))
    saved()
    await aMoment()
    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload a tab that never ran analytics', async () => {
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    act(withdrawnElsewhere)
    act(() => shown('visible'))
    expect(reload).not.toHaveBeenCalled()
    expect(banner()).toBeNull()
  })

  it('has nothing to say about another key', async () => {
    localStorage.setItem(KEY, 'granted')
    const { AnalyticsConsent } = await openTab()
    show(<AnalyticsConsent />)
    localStorage.setItem(KEY, 'denied')
    storageEvent('stick-figures.metronome')
    expect(reload).not.toHaveBeenCalled()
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
