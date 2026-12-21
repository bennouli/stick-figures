import { useSyncExternalStore } from 'react'

export type AnalyticsConsent = 'granted' | 'denied'

const KEY = 'stick-figures.analytics-consent'
const listeners = new Set<() => void>()
/** The answer this tab last acted on, to tell a withdrawal in another tab apart from other changes. */
let known: AnalyticsConsent | undefined

function read(): AnalyticsConsent | undefined {
  const stored = localStorage.getItem(KEY)
  return stored === 'granted' || stored === 'denied' ? stored : undefined
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  known = read()
  // A null key means another tab cleared all storage.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return
    const previous = known
    known = read()
    // Another tab withdrew consent; this tab's script may already run.
    if (previous === 'granted' && known !== 'granted') window.location.reload()
    else listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** The visitor's answer to the analytics question, undefined until they answer. */
export function useAnalyticsConsent() {
  return useSyncExternalStore(subscribe, read)
}

/** Withdrawing consent reloads the page, since the analytics script cannot be unloaded once it runs. */
export function setAnalyticsConsent(consent: AnalyticsConsent) {
  const withdrawn = read() === 'granted' && consent === 'denied'
  localStorage.setItem(KEY, consent)
  known = consent
  if (withdrawn) window.location.reload()
  else listeners.forEach((listener) => listener())
}
