import { useEffect, useRef } from 'react'
import { useBlocker } from 'react-router'

/**
 * Holds every way off the page while there are unsaved changes: a button that navigates, a tab or the
 * browser's back button wait for an answer; a reload or closing the tab gets the browser's own question.
 * Needs a data router around it.
 */
export function useConfirmLeave(dirty: boolean) {
  const settled = useRef(false)

  useEffect(() => {
    if (!dirty) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [dirty])

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !settled.current && currentLocation.pathname !== nextLocation.pathname)

  return {
    /** A way off the page is waiting for an answer. */
    asking: blocker.state === 'blocked',
    /** The answer that keeps the page and its changes. */
    stay: () => blocker.reset?.(),
    /** The answer that goes on and drops the changes. */
    leave: () => blocker.proceed?.(),
    /**
     * Runs a way off the page that settles the changes itself, such as a save that then leaves:
     * it is not asked about. The page must be gone afterwards, as nothing is asked from then on.
     */
    pass: (go: () => void) => {
      settled.current = true
      go()
    },
  }
}
