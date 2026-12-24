import { useEffect } from 'react'
import { useBlocker } from 'react-router'

/** True only while a way off the page that `passing` was given is being taken. There is one page at a time. */
let settled = false

/** How many parts of the page have unsaved changes now. */
let holding = 0
/** Who wants to know when none has any more. */
const waiting = new Set<() => void>()

/** Whether a reload would cost the user unsaved changes, so that the browser would ask them first. */
export const isHeld = () => holding > 0

/** Calls `listener` each time the unsaved changes of the page are gone: saved, discarded, or taken back. They can be there again at once, as when a page is drawn anew: look at `isHeld` a moment later. */
export const whenLetGo = (listener: () => void) => void waiting.add(listener)

/** Holds the page back from being reloaded. Gives back what lets it go. */
function hold() {
  const ask = (e: BeforeUnloadEvent) => e.preventDefault()
  window.addEventListener('beforeunload', ask)
  holding += 1
  return () => {
    window.removeEventListener('beforeunload', ask)
    holding -= 1
    if (!isHeld()) for (const letGo of waiting) letGo()
  }
}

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
  useEffect(() => (dirty ? hold() : undefined), [dirty])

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
