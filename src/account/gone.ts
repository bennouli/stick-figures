/**
 * Whether an account's data has gone from the device, by what a tab sees of the device (rules A14 and A17).
 *
 * A device can stop being connected to its account in two ways. Everything of the account is removed: the
 * user signed out, removed it, or let another account take the device over. Or the account is gone, and the
 * device forgets it and keeps what it holds. The device does not say afterwards which of them it was, and a
 * tab that was asleep may see no more than the end.
 */

import type { Connected } from '../store/device'
import { type Held, nameOf } from '../store/held'
import { showing } from '../store/record'

/** What a tab sees of the device at one moment. */
export interface Seen {
  connected?: Connected
  held: Held
}

/** The names of the exercises and routines that are there to be kept: a delete that waits to be sent is none. */
const own = (held: Held) => [...held.values()].filter((record) => (record.kind === 'exercise' || record.kind === 'routine') && showing(record).doc !== null).map(nameOf)

/**
 * Whether the data of the account the device was connected to `before` has gone from it. A device that
 * forgets its account keeps every exercise and routine it shows, so it has gone when none of them is held any
 * more. When there was none, the account says it: a device forgets one that it has asked to be deleted, or
 * whose address is signed in to the account that came after it.
 */
export function dataGone(before: Seen, { connected, held }: Seen): boolean {
  if (before.connected === undefined || before.connected.account === connected?.account) return false
  const known = own(before.held)
  if (known.length > 0) return !known.some((name) => held.has(name))
  return before.connected.session !== 'asked' && before.connected.email !== connected?.email
}
