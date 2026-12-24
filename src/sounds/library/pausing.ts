/** To be waited for between the steps of something long. */
export type Pause = () => Promise<void> | undefined

/** In milliseconds. A pause can last 4 ms by itself, too long for one after every small step. */
const LONG = 50

/**
 * Gives the page its turn while something long is going on, so that it can draw and take a tap on Cancel. What it gives
 * is called and waited for after every small step. It pauses when enough time has passed, and fails with the reason of
 * `signal` once that says so.
 */
export function pausing(signal?: AbortSignal): Pause {
  let since = performance.now()
  return () => {
    signal?.throwIfAborted()
    if (performance.now() - since < LONG) return undefined
    return new Promise<void>((resolve) => setTimeout(resolve)).then(() => {
      since = performance.now()
      signal?.throwIfAborted()
    })
  }
}
