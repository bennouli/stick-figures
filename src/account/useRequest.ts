import { useState } from 'react'
import type { Why } from './texts'

/**
 * The requests of one part of the account page, one at a time: `busy` while one is on its way, so that its
 * button can be disabled, and `why` the last one brought nothing to go on with, until the next one or until
 * it is `settled`. `Reason` is what these requests can fail for.
 */
export function useRequest<Reason extends string = Why>() {
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState<Reason>()
  /** Waits for a request, and gives back what it came to. */
  async function made<T extends { ok: true } | { ok: false; why: Reason }>(request: Promise<T>): Promise<T> {
    setBusy(true)
    setWhy(undefined)
    const came = await request
    setBusy(false)
    if (!came.ok) setWhy(came.why)
    return came
  }
  return { busy, why, made, settled: () => setWhy(undefined) }
}
