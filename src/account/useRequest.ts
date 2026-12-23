import { useState } from 'react'
import type { Why } from './texts'

/** What every request of the account page comes back with: it went well, or why not. */
type Came = { ok: true } | { ok: false; why: Why }

/**
 * The requests of one form of the account page, one at a time: `busy` while one is on its way, so that its
 * button can be disabled, and `why` the last one brought nothing to go on with.
 */
export function useRequest() {
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState<Why>()
  /** Waits for a request, and gives back what it came to. */
  async function made<T extends Came>(request: Promise<T>): Promise<T> {
    setBusy(true)
    setWhy(undefined)
    const came = await request
    setBusy(false)
    if (!came.ok) setWhy(came.why)
    return came
  }
  return { busy, why, made }
}
