import { useSyncExternalStore } from 'react'
import { isHeld, whenLetGo } from '../lib/useConfirmLeave'
import { deviceStore } from '../store/deviceStore'

export type AnalyticsConsent = 'granted' | 'denied'

/** The answer is stored per analytics provider: consent given for one does not cover another. */
const KEY = 'stick-figures.analytics-consent.cloudflare'
/** Where the answer about Vercel Web Analytics was stored. */
const OLD_KEY = 'stick-figures.analytics-consent'

// A refusal carries over to the new provider; an earlier "allow" does not, so those visitors are asked again.
if (localStorage.getItem(OLD_KEY) === 'denied' && localStorage.getItem(KEY) === null) localStorage.setItem(KEY, 'denied')
localStorage.removeItem(OLD_KEY)
const listeners = new Set<() => void>()
/** Whether this tab may run the analytics script. Only a reload clears it, since the script cannot be unloaded. */
let scriptLoaded = false
/** Stops waiting for the device store to hold everything, if the tab waits for that. */
let stopWaiting = () => {}

function read(): AnalyticsConsent | undefined {
  const stored = localStorage.getItem(KEY)
  return stored === 'granted' || stored === 'denied' ? stored : undefined
}

/**
 * Reloads the tab when it may run the script and consent is gone. Not while the visitor has unsaved changes, or
 * ones that are stored nowhere yet: the browser would ask about the first and lose the others. Then it is tried
 * again whenever that can have changed, and the visitor is asked nothing. It is safe to call at any time.
 */
function stopScript() {
  if (!scriptLoaded || read() === 'granted') return
  if (!isHeld() && !deviceStore().isOnlyHere()) return window.location.reload()
  stopWaiting()
  stopWaiting = deviceStore().subscribe(stopOnceStored)
}

/** The same once what was saved just now is stored. */
const stopOnceStored = () => void deviceStore().settled().then(stopScript)
whenLetGo(stopOnceStored)

/** Acts on the answer as it is stored now, and tells whoever shows it. */
function settle() {
  stopScript()
  stopOnceStored()
  listeners.forEach((listener) => listener())
}

// Another tab can change the answer at any time, also while this one shows nothing that has to do with it, like
// the error page. So the page listens for as long as it lives. A null key means that all storage was cleared.
window.addEventListener('storage', ({ key }) => {
  if (key === KEY || key === null) settle()
})
// A tab that was asleep then has not heard of it.
document.addEventListener('visibilitychange', settle)
window.addEventListener('pageshow', settle)

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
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
  settle()
}
