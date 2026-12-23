/**
 * Everything a device holds, and the steps that are made to all of it.
 *
 * Beside its records a device remembers a few things, which IndexedDB keeps in `meta`: the counter that
 * arrival numbers come from, the account the device is connected to, and how far it has received what that
 * account holds. A step that needs more than the records, as every step of a sync run does, is a
 * `DeviceStep`: it is handed all of this as IndexedDB holds it at that moment, says what is to be held
 * from then on, and gives something back to whoever asked for it (rule D11).
 *
 * Whose the records are is said in one place: the account that `meta` names. Everything a device holds
 * that came from an account, or is on its way to one, belongs to that account. So a device that is
 * connected to no account holds nothing of one: every record is one that no account ever had
 * (`ofNoAccount`), and there is no cursor. The two steps that change the account keep it so: `connecting`
 * connects only a device that holds nothing of an account, and the only way to be connected to none again
 * is `removingAccountData`, which removes everything.
 */

import { ARRIVAL } from './database'
import type { Change, Held, Step } from './held'
import { ofNoAccount } from './record'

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
  /** The account the device is connected to. None: the device holds nothing of an account. A cursor cannot be without its account. */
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

/**
 * What has to be written to `meta` so that it holds `after`: only what differs from what is `stored`
 * there. What is stored and was not read, such as a cursor without its account, is removed with the first
 * step that is carried out: it can never become the cursor of an account the device is connected to later.
 */
export function rememberedWrites(stored: ReadonlyMap<string, unknown>, after: Remembered): Array<[name: string, value: unknown]> {
  return asStored(after).filter(([name, value]) => stored.get(name) !== value)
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
  /**
   * Nothing that is stored as a record stays, also what this version of the app cannot read. `changes` are
   * then made to a device that holds nothing.
   */
  clear?: true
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

/** Whether the device holds something of an account: it is connected to one, or one of its records is not one that no account ever had. */
const holdsOfAnAccount = ({ held, remembered }: Device) => remembered.connected !== undefined || [...held.values()].some((record) => !ofNoAccount(record))

/**
 * How connecting a device to an account went.
 * - `connected`: the device held nothing of an account, and is connected to this one now. What it holds
 *   was made without an account, and its first sync run adds it to this one (rule A11).
 * - `resumed`: the device was connected to this account already. Nothing changed (rule A9).
 * - `holds-another`: the device holds the data of another account, and nothing changed. It can be
 *   connected once that data is removed (`removingAccountData`), which is for the user to decide (rule A10).
 */
export type HowConnected = 'connected' | 'resumed' | 'holds-another'

/**
 * Connects the device to an account: from now on a sync run syncs with it. The device has received
 * nothing of it yet, so its first pull is a complete one. Only a device that holds nothing of an account
 * is connected, so that what one account had is never sent to another, or compared with what another has.
 *
 * A device that names no account and yet holds a record of one is in a state that no step leaves. It is
 * treated as holding another account's data: it shows what it holds, syncs with nobody, and is not
 * connected before that data is removed.
 */
export const connecting =
  (account: string): DeviceStep<HowConnected> =>
  (device) => {
    if (device.remembered.connected?.account === account) return { changes: [], answer: 'resumed' }
    if (holdsOfAnAccount(device)) return { changes: [], answer: 'holds-another' }
    return { changes: [], remembered: { arrival: device.remembered.arrival, connected: { account } }, answer: 'connected' }
  }

/**
 * Removes the account's data from the device (rule A14): every record, the user settings among them, the
 * cursor and the remembered account, in one transaction. Afterwards the device is connected to no account
 * and holds nothing. The counter of arrivals stays, and so does what is not in the device store: the
 * device settings and the exercises that ship with the app.
 *
 * This is the only way for a device to be connected to no account again. A device that holds nothing of
 * an account has no account's data: nothing is removed from it.
 */
export const removingAccountData: DeviceStep<void> = (device) =>
  holdsOfAnAccount(device) ? { clear: true, changes: [], remembered: { arrival: device.remembered.arrival }, answer: undefined } : { changes: [], answer: undefined }
