import { useEffect } from 'react'
import { useBlocker } from 'react-router'

/** True only while a way off the page that `passing` was given is being taken. There is one page at a time. */
let settled = false

/**
 * Runs a way off the page that settles the unsaved changes itself, such as a save that then leaves: it is
 * not asked about. Only what `go` itself navigates to is let through, and only at once, as `navigate(path)`
 * does: a step in the history (`navigate(-1)`) happens later and is asked about. If `go` leaves nothing, the
 * page is held as before.
 */
export function passing(go: () => void) {
  settled = true
  try {
    go()
  } finally {
    settled = false
  }
}

/**
 * Holds every way off the page while there are unsaved changes: a button that navigates, a tab or the
 * browser's back button wait for an answer; a reload or closing the tab gets the browser's own question.
 * Needs a data router around it.
 */
export function useConfirmLeave(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [dirty])

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !settled && currentLocation.pathname !== nextLocation.pathname)

  return {
    /** A way off the page is waiting for an answer. */
    asking: blocker.state === 'blocked',
    /** The answer that keeps the page and its changes. */
    stay: () => blocker.reset?.(),
    /** The answer that goes on and drops the changes. */
    leave: () => blocker.proceed?.(),
  }
}
