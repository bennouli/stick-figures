/**
 * What a device makes of what the server says about its session: one table, and the steps that carry it
 * out on what the device remembers.
 *
 * The server says who is signed in when a code was entered, when a sync run was refused for want of a
 * session or because the session belongs to another account, and, for a device that has asked for its
 * account to be deleted, when a run was answered. It says what became of the account when it is asked to
 * delete it. Each time the same decision is made, here and nowhere else. Whoever asked a question that got
 * no answer says so too, and then nothing happens (rules A8 and A19).
 */

import { type Account, type Connected, connecting, type Device, type DeviceStep, type Done, forgettingAccount, removingAccountData, type Session, syncing } from '../store/device'
import { applied } from '../store/held'
import { type DeviceRecord, type FreshId, ofNoAccount, type RecordKey } from '../store/record'
import { neverSent, statusOf } from './status'

/**
 * What the server says about the session of this browser: the account that is signed in, or that there is
 * no session. Asked to delete the account, it says that it is `deleted`, that there is no session, or, with
 * a refusal, that it is `not-deleted`. `no-session-to-delete`: it was asked to delete the account for the
 * first time and there was no session to do it with, so it deleted nothing. After an earlier request whose
 * answer was lost it says `no-session` instead, as that one can be why there is none. `no-answer` is not the
 * server's word: nothing came back that could be read (no network, a server error, a 503), or nothing that
 * says what became of an earlier request to delete the account.
 */
export type Said = { account: Account } | 'no-session' | 'no-session-to-delete' | 'deleted' | 'not-deleted' | 'no-answer'

/**
 * What to do with what the server said.
 * - `connect`: the device holds nothing of an account: it is connected to the one that is signed in, and
 *   its first sync run adds what was made on it (rules A2 and A11).
 * - `resume`: the device's own account is signed in: its session holds, and sync goes on (rule A9).
 * - `renew`: the address of the device's account is signed in as another account, so the device's account
 *   was deleted and this one came after it. The device forgets the one and is connected to the other as
 *   with `connect`, and asks nothing (rules A10 and A18).
 * - `ask`: an account with another address is signed in than the one whose data the device holds. It waits for the user's
 *   answer, and no sync run starts before it (rule A10).
 * - `end`: the session has ended. Sync stops, the user is told once, and nothing is removed (rule A8).
 * - `end-undeleted`: the session has ended as with `end`, and the account was not deleted for that reason,
 *   which the account page says (rule A19).
 * - `forget`: the account is gone. The device forgets it and keeps what it holds (rule A17). A device that has
 *   asked for its account to be deleted learns that from having no session, too (rule A19).
 * - `miss`: the device has asked for its account to be deleted, and its session holds: the request never
 *   arrived, which the account page says (rule A19).
 * - `keep`: the server refused to delete the account. The session holds as before.
 * - `withdraw`: the account that waited for the user's answer is signed in no longer. Nobody waits.
 * - `nothing`: nothing changes.
 */
export type Decision = 'connect' | 'resume' | 'renew' | 'ask' | 'end' | 'end-undeleted' | 'forget' | 'miss' | 'keep' | 'withdraw' | 'nothing'

/**
 * What a device remembers, as far as the decision depends on it. What came of a request to delete the account
 * makes no difference to it once it is known: the session holds, or it has ended.
 */
type Remembers = 'no-account' | 'holds' | 'asked' | 'ended' | 'waiting'

/** What the server said, as far as the decision depends on it. An account is the device's own, the one that came after it, or somebody else's. */
type Says = 'its-account' | 'its-next-account' | 'another-account' | Extract<Said, string>

/** The decision for everything a device can remember and everything it can be told. */
const DECISIONS: Record<Remembers, Record<Says, Decision>> = {
  'no-account': { 'its-account': 'connect', 'its-next-account': 'connect', 'another-account': 'connect', 'no-session': 'nothing', 'no-session-to-delete': 'nothing', deleted: 'nothing', 'not-deleted': 'nothing', 'no-answer': 'nothing' },
  holds: { 'its-account': 'resume', 'its-next-account': 'renew', 'another-account': 'ask', 'no-session': 'end', 'no-session-to-delete': 'end-undeleted', deleted: 'forget', 'not-deleted': 'nothing', 'no-answer': 'nothing' },
  asked: { 'its-account': 'miss', 'its-next-account': 'renew', 'another-account': 'ask', 'no-session': 'forget', 'no-session-to-delete': 'end-undeleted', deleted: 'forget', 'not-deleted': 'keep', 'no-answer': 'nothing' },
  ended: { 'its-account': 'resume', 'its-next-account': 'renew', 'another-account': 'ask', 'no-session': 'nothing', 'no-session-to-delete': 'end-undeleted', deleted: 'forget', 'not-deleted': 'nothing', 'no-answer': 'nothing' },
  waiting: { 'its-account': 'resume', 'its-next-account': 'renew', 'another-account': 'ask', 'no-session': 'withdraw', 'no-session-to-delete': 'end-undeleted', deleted: 'forget', 'not-deleted': 'nothing', 'no-answer': 'nothing' },
}

/** What a session that nobody waits on counts as. */
const SAME_AS = { holds: 'holds', missed: 'holds', asked: 'asked', ended: 'ended', 'ended-undeleted': 'ended' } as const

const remembers = (connected: Connected | undefined): Remembers => {
  if (!connected) return 'no-account'
  if (typeof connected.session === 'object') return 'waiting'
  return SAME_AS[connected.session]
}

/**
 * Two accounts are one when their ids are the same. An address has one account at a time and keeps it until
 * that is deleted, so another id with the same address is the account that came after the device's own
 * (rule S16).
 */
const says = (connected: Connected | undefined, said: Said): Says => {
  if (typeof said === 'string') return said
  if (connected?.account === said.account.id) return 'its-account'
  return connected?.email === said.account.email ? 'its-next-account' : 'another-account'
}

/**
 * What to do when a device that remembers `connected` is told `said`. Both carry their address: the
 * device's account in `connected`, the one that is signed in in `said`.
 */
export const decide = (connected: Connected | undefined, said: Said): Decision => DECISIONS[remembers(connected)][says(connected, said)]

/**
 * What was done with what the server said: the decision that was carried out. With `connect` also the
 * exercises and routines the device held then, which were made without an account and which the first
 * sync run adds to this one (rule A11). `renew` ends as a `connect`, too: once the device has forgotten its
 * account, what it holds was made without one. `refused`: the device was to be connected and could not be,
 * because it names no account and yet holds a record of one, which no step of this app leaves, or because an
 * account's data was removed from it since the user began to sign in (`unlessRemovedSince`).
 */
export type Heard = { did: 'connect'; made: RecordKey[] } | { did: Exclude<Decision, 'connect' | 'renew'> | 'refused' }

/** Whether the record is an exercise or a routine that was made on the device without an account. */
const madeWithoutAnAccount = (record: DeviceRecord) => (record.kind === 'exercise' || record.kind === 'routine') && ofNoAccount(record)

/**
 * What a device holds and remembers once its session with its account is `session`: nothing else changes.
 * A device that is connected to no account has no session, and stays as it is.
 */
const sessionBecomes = ({ remembered }: Device, session: Session): Pick<Done<unknown>, 'changes' | 'remembered'> => ({
  changes: [],
  ...(remembered.connected && { remembered: { ...remembered, connected: { ...remembered.connected, session } } }),
})

/** Connects a device that holds nothing of an account to the one that is signed in, and says what the device made without one. */
function connectingTo(account: Account, device: Device): Done<Heard> {
  const done = connecting(account)(device)
  if (done.answer !== 'connected') return { changes: [], answer: { did: 'refused' } }
  const made = [...device.held.values()].filter(madeWithoutAnAccount).map(({ kind, id }): RecordKey => ({ kind, id }))
  return { ...done, answer: { did: 'connect', made } }
}

/** Makes the device forget its account and connects it to the one that came after it, in one step. */
function renewing(account: Account, device: Device, freshId: FreshId): Done<Heard> {
  const { changes, remembered = device.remembered } = forgettingAccount(freshId)(device)
  return { ...connectingTo(account, { ...device, held: applied(device.held, changes), remembered }), changes }
}

/** What each decision makes of a device when the server named the account that is signed in. */
const WITH_ACCOUNT: Partial<Record<Decision, (account: Account, device: Device, freshId: FreshId) => Done<Heard>>> = {
  connect: connectingTo,
  renew: renewing,
  resume: (account, device) => ({ ...connecting(account)(device), answer: { did: 'resume' } }),
  ask: (waiting, device) => ({ ...sessionBecomes(device, { waiting }), answer: { did: 'ask' } }),
}

/** What the session with the device's account is after a decision that changes nothing else. */
const SESSION_AFTER = { end: 'ended', 'end-undeleted': 'ended-undeleted', withdraw: 'ended', miss: 'missed', keep: 'holds' } as const

const changesTheSession = (decision: Decision): decision is keyof typeof SESSION_AFTER => Object.hasOwn(SESSION_AFTER, decision)

/** What a decision makes of a device. `account` is the one the server said is signed in, when it said so. */
function carriedOut(decision: Decision, device: Device, account: Account | undefined, freshId: FreshId): Done<Heard> {
  if (changesTheSession(decision)) return { ...sessionBecomes(device, SESSION_AFTER[decision]), answer: { did: decision } }
  if (decision === 'forget') return { ...forgettingAccount(freshId)(device), answer: { did: decision } }
  const made = account && WITH_ACCOUNT[decision]?.(account, device, freshId)
  return made ?? { changes: [], answer: { did: 'nothing' } }
}

/**
 * Carries out what the server said, on what the device remembers at that moment and in the transaction
 * that reads it. `about` is the account the server was asked about, when its word is the answer to a sync
 * request or to the request to delete it: it does nothing on a device that is connected to another account by then, or to none.
 * `freshId` gives the ids of the swaps that become records of their own when the device forgets its account.
 *
 * It is safe to carry out twice: what was done the first time is found done, and the second time does
 * nothing. So the end of a session is learned once, whoever is told how often (rule A8).
 */
export const hearing =
  (said: Said, freshId: FreshId, about?: string): DeviceStep<Heard> =>
  (device) => {
    const { connected } = device.remembered
    const decision = about !== undefined && connected?.account !== about ? 'nothing' : decide(connected, said)
    return carriedOut(decision, device, typeof said === 'string' ? undefined : said.account, freshId)
  }

/** `step`, unless an account's data was removed from the device since it counted `removals`: then the device is `refused` (rule A14). */
export const unlessRemovedSince =
  (removals: number, step: DeviceStep<Heard>): DeviceStep<Heard> =>
  (device) =>
    device.removals > removals ? { changes: [], answer: { did: 'refused' } } : step(device)

/** The account that waits for the user's answer on a device, if one does. */
const waitingOn = (connected: Connected | undefined): Account | undefined => (typeof connected?.session === 'object' ? connected.session.waiting : undefined)

/**
 * What a step did that was to remove an account's data after the user was told how many changes are lost with
 * it (rule A13).
 * - `removed`: everything of the account is gone from the device.
 * - `more`: more would have been lost than the user was told, because something was saved since. Nothing was
 *   removed.
 * - `nothing`: there was nothing to remove.
 */
export type Removal = 'removed' | 'more' | 'nothing'

/** Whether more changes would be lost with the account's data than the user was `told`. */
const losesMore = ({ held }: Device, told: number) => neverSent(statusOf(held)) > told

/** Removes the account's data from the device (rules A14 and P5), if no more is lost with it than the user was `told`. */
export const removingData =
  (told: number): DeviceStep<Removal> =>
  (device) => {
    if (losesMore(device, told)) return { changes: [], answer: 'more' }
    const done = removingAccountData(device)
    return { ...done, answer: done.clear ? 'removed' : 'nothing' }
  }

/**
 * The server has ended the session, as the user asked it to: the account's data is removed like with
 * `removingData`. When it is not, the device's session has ended, and everything is still there (rule A13).
 */
export const signingOut =
  (told: number): DeviceStep<Removal> =>
  (device) => {
    const done = removingData(told)(device)
    return done.answer === 'more' ? { ...sessionBecomes(device, 'ended'), answer: 'more' } : done
  }

/**
 * The user lets the account that waits take the device over (rule A10): the earlier account's data is
 * removed, every record and the cursor, and the device is connected to the account that waited, in one
 * transaction. It then holds nothing, so its first run is that of a first sign-in on an empty device.
 *
 * Nothing is done when more would be lost than the user was `told`: the account goes on waiting. Nor when
 * nobody waited, so the answer cannot be given twice.
 */
export const takingOver =
  (told: number): DeviceStep<Removal> =>
  (device) => {
    const { arrival, connected } = device.remembered
    const waiting = waitingOn(connected)
    if (!waiting) return { changes: [], answer: 'nothing' }
    if (losesMore(device, told)) return { changes: [], answer: 'more' }
    return { clear: true, changes: [], remembered: { arrival, connected: { account: waiting.id, email: waiting.email, session: 'holds' } }, answer: 'removed' }
  }

/**
 * The user turns the account that waits away (rule A10): nobody waits, and the device is as it was,
 * connected to its account with the session ended. The server has ended the session of the account that
 * waited before this (`turnAway`). Gives back that account, or nothing when nobody waited.
 */
export const declining: DeviceStep<Account | undefined> = (device) => {
  const waiting = waitingOn(device.remembered.connected)
  return waiting ? { ...sessionBecomes(device, 'ended'), answer: waiting } : { changes: [], answer: undefined }
}

/**
 * Whether the server may be asked to delete the account.
 * - `asked`: it may, and the device remembers it. No request before this one can have deleted the account.
 * - `asked-again`: it may, and the device had asked before and does not know what came of that.
 * - `cannot`: the device is not signed in to this account, as far as it knows.
 */
export type Asking = 'asked' | 'asked-again' | 'cannot'

/**
 * The user has asked for the account to be deleted (rule A19). The device remembers that before the server is
 * asked, so that it knows what to make of having no session if the answer is lost.
 */
export const askingToDelete =
  (account: string): DeviceStep<Asking> =>
  (device) => {
    const connected = syncing(device.remembered.connected, account)
    if (typeof connected === 'string') return { changes: [], answer: 'cannot' }
    return { ...sessionBecomes(device, 'asked'), answer: connected.session === 'asked' ? 'asked-again' : 'asked' }
  }

/** The user has read that the account was not deleted and lets it be: there is nothing left to say of that (rule A19). */
export const lettingBe: DeviceStep<void> = (device) =>
  device.remembered.connected?.session === 'missed' ? { ...sessionBecomes(device, 'holds'), answer: undefined } : { changes: [], answer: undefined }
