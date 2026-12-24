/**
 * Everything a device holds, and the steps that are made to all of it.
 *
 * Beside its records a device remembers a few things, which IndexedDB keeps in `meta`: the counter that
 * arrival numbers come from, how often an account's data was removed from the device, the account the device
 * is connected to, what it knows of its session with that account, and how far it has received what the
 * account holds. A step that needs more than the records, as every step of a sync run does, is a
 * `DeviceStep`: it is handed all of this as IndexedDB holds it at that moment, says what is to be held from
 * then on, and gives something back to whoever asked for it (rule D11).
 *
 * Whose the records are is said in one place: the account that `meta` names. Everything a device holds
 * that came from an account, or is on its way to one, belongs to that account. So a device that is
 * connected to no account holds nothing of one: every record is one that no account ever had
 * (`ofNoAccount`), and there is no cursor. Every step that changes the account keeps it so. `connecting`
 * connects only a device that holds nothing of an account. There are two ways to be connected to none again:
 * `removingAccountData`, which removes everything, and `forgettingAccount`, which makes every record one that
 * no account ever had. And `takingOver` (`src/account/decision.ts`) removes everything and connects the
 * device to the account that waited, in one step.
 */

import { isCount, isNonEmptyText } from '../sync/protocol'
import { ARRIVAL } from './database'
import type { Change, Held, Step } from './held'
import { type DeviceRecord, forget, type FreshId, ofNoAccount, swapOfItsOwn } from './record'

/**
 * The names under which `meta` keeps the account the device is connected to: its id, its email address, the
 * cursor of its last pull, what is known of its session, and the account that waits to take the device over.
 */
export const ACCOUNT = 'account'
export const EMAIL = 'email'
export const CURSOR = 'cursor'
export const SESSION = 'session'
export const WAITING = 'waiting'
export const WAITING_EMAIL = 'waiting-email'
/** The name under which `meta` counts how often an account's data was removed from the device. It belongs to no account. */
export const REMOVALS = 'removals'

/** An account as the server names it: its id, and the email address it belongs to. */
export interface Account {
  id: string
  email: string
}

/**
 * What a device knows of its session with the account it is connected to.
 * - `holds`: nothing has said otherwise.
 * - `asked`: nothing has said otherwise, and the user has asked for the account to be deleted. The server has
 *   not said what came of that. Its next word on the session says it (rule A19).
 * - `missed`: the session holds, and a request to delete the account never arrived. The account page says so
 *   until the user asks again or lets the account be (rule A19).
 * - `ended`: the server has said that there is no session (rule A8). The device stays connected to the
 *   account and keeps everything, until the user signs in again or removes the account's data.
 * - `ended-undeleted`: the session has ended, which the device learned from asking for the account to be
 *   deleted: the account was not deleted. The account page says so until the user signs in again (rule A19).
 * - `waiting`: the session has ended, and the user has signed in to another account since. That account
 *   waits for the user's answer: it takes the device over, or it is signed out again (rule A10).
 */
export type Session = 'holds' | 'asked' | 'missed' | 'ended' | 'ended-undeleted' | { waiting: Account }

/** Whether a session is believed to hold. Only a device whose session is syncs (rule Y3), and only it is shown as signed in. */
export const holds = (session: Session): boolean => session === 'holds' || session === 'asked' || session === 'missed'

/** The account a device is connected to, and how far the device has received what the account holds. */
export interface Connected {
  /** The account's id. Every sync request names it (rule S18). */
  account: string
  /** The account's email address, which the device knows also without a network (rule A7). */
  email: string
  session: Session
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
  /**
   * The account the device is connected to. None: the device holds nothing of an account. A cursor, an
   * address and a session cannot be without their account.
   */
  connected?: Connected
}

/** The account that `meta` names under an id and an address, when it names both. */
const accountAt = (id: unknown, email: unknown): Account | undefined => (isNonEmptyText(id) && isNonEmptyText(email) ? { id, email } : undefined)

/**
 * What `meta` says of the session. Anything this version does not write says nothing, and then the session
 * is believed to hold: the next sync run learns better. An account that is said to wait and is not named
 * in full is none: the session has ended, and the user signs in again.
 */
function readSession(meta: ReadonlyMap<string, unknown>): Session {
  const said = meta.get(SESSION)
  if (said === 'asked' || said === 'missed' || said === 'ended' || said === 'ended-undeleted') return said
  if (said !== 'waiting') return 'holds'
  const waiting = accountAt(meta.get(WAITING), meta.get(WAITING_EMAIL))
  return waiting ? { waiting } : 'ended'
}

/** The account that `meta` says the device is connected to, with everything that belongs to it. */
function readConnected(meta: ReadonlyMap<string, unknown>): Connected | undefined {
  const account = accountAt(meta.get(ACCOUNT), meta.get(EMAIL))
  const cursor = meta.get(CURSOR)
  return account && { account: account.id, email: account.email, session: readSession(meta), ...(isCount(cursor) && { cursor }) }
}

/**
 * Reads what `meta` holds. It is outside data, read here once. What is not there, or is not what this
 * version of the app writes, counts as not there: a counter at 0, no account, no cursor.
 */
export function readRemembered(meta: ReadonlyMap<string, unknown>): Remembered {
  const [arrival, connected] = [meta.get(ARRIVAL), readConnected(meta)]
  return { arrival: isCount(arrival) ? arrival : 0, ...(connected && { connected }) }
}

/** What `meta` is to hold of a session under each of its names. undefined: nothing. A session that holds leaves nothing. */
function sessionAsStored(session: Session = 'holds'): Array<[name: string, value: unknown]> {
  const waiting = typeof session === 'object' ? session.waiting : undefined
  const said = typeof session === 'object' ? 'waiting' : session
  return [
    [SESSION, said === 'holds' ? undefined : said],
    [WAITING, waiting?.id],
    [WAITING_EMAIL, waiting?.email],
  ]
}

/** What `meta` is to hold under each of its names for a device that remembers this. undefined: nothing. */
const asStored = ({ arrival, connected }: Remembered): Array<[name: string, value: unknown]> => [
  [ARRIVAL, arrival],
  [ACCOUNT, connected?.account],
  [EMAIL, connected?.email],
  [CURSOR, connected?.cursor],
  ...sessionAsStored(connected?.session),
]

/**
 * What has to be written to `meta` so that it holds `after`: only what differs from what is `stored`
 * there. What is stored and was not read, such as a cursor without its account, is removed with the first
 * step that is carried out: it can never become the cursor of an account the device is connected to later.
 */
export function rememberedWrites(stored: ReadonlyMap<string, unknown>, after: Remembered): Array<[name: string, value: unknown]> {
  return asStored(after).filter(([name, value]) => stored.get(name) !== value)
}

/**
 * How often an account's data was removed from the device: how often a step has cleared it. The store counts
 * that itself with every such step, so none can forget to. The count only goes up, and no step takes it away.
 * Whoever finds it higher than before knows that what was there then is gone, whatever has happened since. A
 * device that forgets its account keeps what it holds, which does not count. Nothing is stored for 0, as on
 * a device from before there was a count.
 */
export function removalsIn(meta: ReadonlyMap<string, unknown>): number {
  const removals = meta.get(REMOVALS)
  return isCount(removals) ? removals : 0
}

/** Everything a device holds, as IndexedDB holds it at one moment. */
export interface Device {
  held: Held
  remembered: Remembered
  /** How often an account's data was removed from it (`removalsIn`). A step can read it and not change it. */
  removals: number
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
   * then made to a device that holds nothing. The store counts it as a removal (`removalsIn`).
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
  ({ held, unreadable }) => ({ changes: step(held, unreadable), answer: undefined })

/** A step that changes nothing and gives back the account the device is connected to, if it is connected to one. */
export const connection: DeviceStep<Connected | undefined> = ({ remembered }) => ({ changes: [], answer: remembered.connected })

/** Whether the device holds something of an account: it is connected to one, or one of its records is not one that no account ever had. */
const holdsOfAnAccount = ({ held, remembered }: Device) => remembered.connected !== undefined || [...held.values()].some((record) => !ofNoAccount(record))

/**
 * Why a device does not sync with an account (rule Y3).
 * - `not-connected`: the device is connected to no account, or to another one.
 * - `session-ended`: the device is connected to it, and its session has ended, or another account waits
 *   for the user's answer (rule A10).
 */
export type NotSyncing = 'not-connected' | 'session-ended'

/**
 * The account as a device remembers it, while the device syncs with `account`: it is connected to it, and
 * its session is believed to hold. Otherwise why it does not. `account` is the one the device is connected
 * to, unless another is asked about.
 *
 * This is the one place that says whether a sync run may send or ask for anything. A run asks here each
 * time it reads what the device holds, before every request.
 */
export function syncing(connected: Connected | undefined, account: string | undefined = connected?.account): Connected | NotSyncing {
  if (connected === undefined || connected.account !== account) return 'not-connected'
  return holds(connected.session) ? connected : 'session-ended'
}

/**
 * How connecting a device to an account went.
 * - `connected`: the device held nothing of an account, and is connected to this one now. What it holds
 *   was made without an account, and its first sync run adds it to this one (rule A11).
 * - `resumed`: the device was connected to this account already. Its session holds again, and nothing
 *   else changed (rule A9).
 * - `holds-another`: the device holds the data of another account, and nothing changed. It can be
 *   connected once that data is removed (`removingAccountData`), which is for the user to decide (rule A10).
 */
export type HowConnected = 'connected' | 'resumed' | 'holds-another'

/**
 * Connects the device to an account the user has signed in to: from now on a sync run syncs with it. The
 * device has received nothing of it yet, so its first pull is a complete one. Only a device that holds
 * nothing of an account is connected, so that what one account had is never sent to another, or compared
 * with what another has.
 *
 * A device that is connected to this account already stays as it is, and its session is believed to hold
 * again: this is the one way an ended session resumes (rule A9). A device whose session has ended is still
 * connected to its account (rule A8), so another account does not get it.
 *
 * A device that names no account and yet holds a record of one is in a state that no step leaves. It is
 * treated as holding another account's data: it shows what it holds, syncs with nobody, and is not
 * connected before that data is removed.
 */
export const connecting =
  ({ id, email }: Account): DeviceStep<HowConnected> =>
  (device) => {
    const { arrival, connected } = device.remembered
    if (connected?.account === id) return { changes: [], remembered: { arrival, connected: { ...connected, email, session: 'holds' } }, answer: 'resumed' }
    if (holdsOfAnAccount(device)) return { changes: [], answer: 'holds-another' }
    return { changes: [], remembered: { arrival, connected: { account: id, email, session: 'holds' } }, answer: 'connected' }
  }

/**
 * Removes the account's data from the device (rule A14): every record, the user settings among them, the
 * cursor and the remembered account, in one transaction. Afterwards the device is connected to no account
 * and holds nothing. The counter of arrivals stays, and so does what is not in the device store: the
 * device settings and the exercises that ship with the app.
 *
 * A device that holds nothing of an account has no account's data: nothing is removed from it.
 */
export const removingAccountData: DeviceStep<void> = (device) =>
  holdsOfAnAccount(device) ? { clear: true, changes: [], remembered: { arrival: device.remembered.arrival }, answer: undefined } : { changes: [], answer: undefined }

/** What is held of a record once the device forgets its account: the record, and what was set aside beside it as another. */
function forgotten(record: DeviceRecord, freshId: FreshId): Change[] {
  const setAside = swapOfItsOwn(record, freshId)
  return [[record, forget(record)], ...(setAside ? [[setAside, setAside] satisfies Change] : [])]
}

/**
 * Makes the device forget its account (rule A17), which is there no more: the account, its session and its
 * cursor go, and every record becomes one that no account ever had, in one transaction. Nothing is discarded:
 * what the device showed stays, the user settings and Keep running among it, and what it had set aside becomes
 * an exercise or a routine of its own, under the id that `freshId` gives it. A device that is connected to no
 * account has none to forget.
 *
 * A record that this version of the app cannot read stays stored as it is (rule D10).
 */
export const forgettingAccount =
  (freshId: FreshId): DeviceStep<void> =>
  ({ held, remembered }) =>
    remembered.connected
      ? { changes: [...held.values()].flatMap((record) => forgotten(record, freshId)), remembered: { arrival: remembered.arrival }, answer: undefined }
      : { changes: [], answer: undefined }
