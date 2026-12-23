/**
 * When a sync run is tried again by itself (rule Y1): only one that started because the network came back, and
 * that got no answer. The browser says that the network is back a little before it can be used. Every other
 * run that gets no answer is left to the next trigger (rule Y13).
 *
 * All of a tab's runs are asked for here, so that a run that starts for any other reason takes the place of one
 * that was to be tried again.
 */

import type { Outcome } from '../sync/run'
import { requestSync } from '../sync/sync'

/** How long to wait before each further try, in milliseconds. After the last one nothing is tried again. */
const WAITS: readonly number[] = [5_000, 15_000]

/** The run that this tab has asked for last. Whoever asks for a run that has not started yet asks for the same one. */
let latest: Promise<Outcome> | undefined
/** What starts the next try. */
let next: ReturnType<typeof setTimeout> | undefined

/** Nothing is tried again any more, also not the run that is going on. */
export function noMoreTries() {
  clearTimeout(next)
  latest = undefined
}

/** Asks for a run. What was to be tried again is not: this run does the same. */
export function requestRun(): Promise<Outcome> {
  noMoreTries()
  latest = requestSync()
  return latest
}

/**
 * Asks for a run because the network came back, with `sync`, which asks for it here and follows up how it ended.
 * A tab that is hidden by the time of the next try, or a browser that is offline again, does not try: coming
 * back starts a run of its own.
 */
export async function syncUntilAnswered(sync: () => Promise<Outcome>, waits = WAITS) {
  const outcome = await sync()
  const [wait, ...later] = waits
  // The same run has the same outcome, as one object: with another one, a run was asked for since.
  if (wait === undefined || outcome.ended !== 'no-answer' || (await latest) !== outcome) return
  next = setTimeout(() => {
    if (navigator.onLine && document.visibilityState === 'visible') void syncUntilAnswered(sync, later)
  }, wait)
}
