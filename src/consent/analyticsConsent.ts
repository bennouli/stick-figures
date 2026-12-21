import { useSyncExternalStore } from 'react'

export type AnalyticsConsent = 'granted' | 'denied'

const KEY = 'stick-figures.analytics-consent'
const listeners = new Set<() => void>()
/** Whether this tab may run the analytics script. Only a reload clears it, since the script cannot be unloaded. */
let scriptLoaded: boolean | undefined

function read(): AnalyticsConsent | undefined {
  const stored = localStorage.getItem(KEY)
  return stored === 'granted' || stored === 'denied' ? stored : undefined
}

function mayRunScript() {
  scriptLoaded ??= read() === 'granted'
  return scriptLoaded
}

/** Reloads when consent is gone from a tab that may run the script, else tells subscribers. */
function settle(consent: AnalyticsConsent | undefined) {
  if (mayRunScript() && consent !== 'granted') return window.location.reload()
  if (consent === 'granted') scriptLoaded = true
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  mayRunScript()
  listeners.add(listener)
  // A null key means another tab cleared all storage.
  const onStorage = (e: StorageEvent) => (e.key === KEY || e.key === null) && settle(read())
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** The visitor's answer to the analytics question, undefined until they answer. */
export function useAnalyticsConsent() {
  return useSyncExternalStore(subscribe, snapshot)
}

/** Marks the tab as soon as a render may mount the script, before any subscription exists. */
function snapshot() {
  const consent = read()
  if (consent === 'granted') scriptLoaded = true
  return consent
}

export function setAnalyticsConsent(consent: AnalyticsConsent) {
  localStorage.setItem(KEY, consent)
  settle(consent)
}
