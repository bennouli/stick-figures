/**
 * Everything a device holds, and the steps that are made to all of it.
 *
 * Beside its records a device remembers a few things, which IndexedDB keeps in `meta`: the counter that
 * arrival numbers come from, the account the device is connected to, and how far it has received what that
 * account holds. A step that needs more than the records, as every step of a sync run does, is a
 * `DeviceStep`: it is handed all of this as IndexedDB holds it at that moment, says what is to be held
 * from then on, and gives something back to whoever asked for it (rule D11).
 */

import { ARRIVAL } from './database'
import type { Change, Held, Step } from './held'

/** The names under which `meta` keeps the account the device is connected to, and the cursor of its last pull. */
export const ACCOUNT = 'account'
export const CURSOR = 'cursor'

/** The account a device is connected to, and how far the device has received what the account holds. */
export interface Connected {
  /** The account's id. Every sync request names it (rule S18). */
  account: string
  /**
   * The cursor of the last answer to a pull that was stored whole (rule Y11). Without one the next pull is
   * a complete one.
   */
  cursor?: number
}

/** What a device remembers beside its records. */
export interface Remembered {
  /** The counter that records get their arrival numbers from. It only goes up, and a new number is one above it. */
  arrival: number
  /** The account the device is connected to. None: the device is not signed in. A cursor cannot be without its account. */
  connected?: Connected
}

/** A whole number of at least 0: what a counter and a cursor are. */
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/**
 * Reads what `meta` holds. It is outside data, read here once. What is not there, or is not what this
 * version of the app writes, counts as not there: a counter at 0, no account, no cursor.
 */
export function readRemembered(meta: ReadonlyMap<string, unknown>): Remembered {
  const [arrival, account, cursor] = [meta.get(ARRIVAL), meta.get(ACCOUNT), meta.get(CURSOR)]
  const connected = typeof account === 'string' && account !== '' ? { account, ...(isCount(cursor) && { cursor }) } : undefined
  return { arrival: isCount(arrival) ? arrival : 0, ...(connected && { connected }) }
}

/** What `meta` is to hold under each of its names for a device that remembers this. undefined: nothing. */
const asStored = ({ arrival, connected }: Remembered): Array<[name: string, value: unknown]> => [
  [ARRIVAL, arrival],
  [ACCOUNT, connected?.account],
  [CURSOR, connected?.cursor],
]

/** What has to be written to `meta` so that it holds `after` where it held `before`: only what differs. */
export function rememberedWrites(before: Remembered, after: Remembered): Array<[name: string, value: unknown]> {
  const was = new Map(asStored(before))
  return asStored(after).filter(([name, value]) => was.get(name) !== value)
}

/** Everything a device holds, as IndexedDB holds it at one moment. */
export interface Device {
  held: Held
  remembered: Remembered
  /**
   * The names (`nameOf`) of stored records that this version of the app cannot read. They are not among
   * `held`, they stay stored as they are, and nothing is written in their place (rule D10).
   */
  unreadable: ReadonlySet<string>
}

/** What a step does to a device, and what it gives back. */
export interface Done<T> {
  /** What is to be held under which key from now on. */
  changes: Change[]
  /** What the device remembers from now on. Left out: what it remembered. */
  remembered?: Remembered
  /** What whoever asked for the step gets back, once all of this is stored. */
  answer: T
}

/**
 * A step that is made to everything a device holds, and gives something back. It is carried out once, on
 * what IndexedDB holds at that moment and in the transaction that writes it, and nothing of it is shown
 * before it is stored. A `Step` is the same for the records alone, with nothing to give back.
 */
export type DeviceStep<T> = (device: Device) => Done<T>

/** A step on the records, as a step on the device. */
export const onRecords =
  (step: Step): DeviceStep<void> =>
  ({ held }) => ({ changes: step(held), answer: undefined })

/** A step that changes nothing and gives back the account the device is connected to, if it is connected to one. */
export const connection: DeviceStep<Connected | undefined> = ({ remembered }) => ({ changes: [], answer: remembered.connected })

/**
 * Connects the device to an account: from now on a sync run syncs with it. The device has received
 * nothing of it yet, so its first pull is a complete one. Connecting to the account the device is
 * connected to already changes nothing: it keeps its cursor.
 */
export const connecting =
  (account: string): DeviceStep<void> =>
  ({ remembered }) => ({ changes: [], remembered: remembered.connected?.account === account ? remembered : { arrival: remembered.arrival, connected: { account } }, answer: undefined })

/**
 * Disconnects the device from its account: the account and the cursor are forgotten, and no sync run runs
 * until the device is connected again. The records stay as they are.
 */
export const disconnecting: DeviceStep<void> = ({ remembered }) => ({ changes: [], remembered: { arrival: remembered.arrival }, answer: undefined })
