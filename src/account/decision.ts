/**
 * What a device makes of what the server says about its session: one table, and the steps that carry it
 * out on what the device remembers.
 *
 * The server says who is signed in at three moments: when a code was entered, when a sync run was refused
 * for want of a session, and when a run was refused because the session belongs to another account. Each
 * time the same decision is made, here and nowhere else. Whoever asked a question that got no answer says
 * so too, and then nothing happens (rule A8).
 */

import { type Account, type Connected, connecting, type Device, type DeviceStep, type Done, type Session } from '../store/device'
import { type DeviceRecord, ofNoAccount, type RecordKey } from '../store/record'

/**
 * What the server says about the session of this browser: the account that is signed in, or that there is
 * no session. `no-answer` is not the server's word: nothing came back that could be read (no network, a
 * server error, a 503).
 */
export type Said = { account: Account } | 'no-session' | 'no-answer'

/**
 * What to do with what the server said.
 * - `connect`: the device holds nothing of an account: it is connected to the one that is signed in, and
 *   its first sync run adds what was made on it (rules A2 and A11).
 * - `resume`: the device's own account is signed in: its session holds, and sync goes on (rule A9).
 * - `ask`: another account is signed in than the one whose data the device holds. It waits for the user's
 *   answer, and no sync run starts before it (rule A10).
 * - `end`: the session has ended. Sync stops, the user is told once, and nothing is removed (rule A8).
 * - `withdraw`: the account that waited for the user's answer is signed in no longer. Nobody waits.
 * - `nothing`: nothing changes.
 */
export type Decision = 'connect' | 'resume' | 'ask' | 'end' | 'withdraw' | 'nothing'

/** What a device remembers, as far as the decision depends on it. */
type Remembers = 'no-account' | 'holds' | 'ended' | 'waiting'

/** What the server said, as far as the decision depends on it: about the device's own account, or about another. */
type Says = 'its-account' | 'another-account' | 'no-session' | 'no-answer'

/** The decision for everything a device can remember and everything it can be told. */
const DECISIONS: Record<Remembers, Record<Says, Decision>> = {
  'no-account': { 'its-account': 'connect', 'another-account': 'connect', 'no-session': 'nothing', 'no-answer': 'nothing' },
  holds: { 'its-account': 'resume', 'another-account': 'ask', 'no-session': 'end', 'no-answer': 'nothing' },
  ended: { 'its-account': 'resume', 'another-account': 'ask', 'no-session': 'nothing', 'no-answer': 'nothing' },
  waiting: { 'its-account': 'resume', 'another-account': 'ask', 'no-session': 'withdraw', 'no-answer': 'nothing' },
}

const remembers = (connected: Connected | undefined): Remembers => {
  if (!connected) return 'no-account'
  return typeof connected.session === 'object' ? 'waiting' : connected.session
}

/** Two accounts are one when their ids are the same. An address says nothing: one that is used again after its account was deleted names another account (rule A10). */
const says = (connected: Connected | undefined, said: Said): Says => {
  if (typeof said === 'string') return said
  return connected?.account === said.account.id ? 'its-account' : 'another-account'
}

/**
 * What to do when a device that remembers `connected` is told `said`. Both carry their address: the
 * device's account in `connected`, the one that is signed in in `said`.
 */
export const decide = (connected: Connected | undefined, said: Said): Decision => DECISIONS[remembers(connected)][says(connected, said)]

/**
 * What was done with what the server said: the decision that was carried out. With `connect` also the
 * exercises and routines the device held then, which were made without an account and which the first
 * sync run adds to this one (rule A11). `refused`: the device was to be connected and could not be,
 * because it names no account and yet holds a record of one, which no step of this app leaves.
 */
export type Heard = { did: 'connect'; made: RecordKey[] } | { did: Exclude<Decision, 'connect'> | 'refused' }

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

/** What a decision makes of a device. `account` is the one the server said is signed in, when it said so. */
function carriedOut(decision: Decision, device: Device, account: Account | undefined): Done<Heard> {
  if (decision === 'end' || decision === 'withdraw') return { ...sessionBecomes(device, 'ended'), answer: { did: decision } }
  if (decision === 'nothing' || !account) return { changes: [], answer: { did: 'nothing' } }
  if (decision === 'connect') return connectingTo(account, device)
  if (decision === 'ask') return { ...sessionBecomes(device, { waiting: account }), answer: { did: 'ask' } }
  return { ...connecting(account)(device), answer: { did: 'resume' } }
}

/**
 * Carries out what the server said, on what the device remembers at that moment and in the transaction
 * that reads it. `about` is the account the server was asked about, when its word is the answer to a sync
 * request: it does nothing on a device that is connected to another account by then, or to none.
 *
 * It is safe to carry out twice: what was done the first time is found done, and the second time does
 * nothing. So the end of a session is learned once, whoever is told how often (rule A8).
 */
export const hearing =
  (said: Said, about?: string): DeviceStep<Heard> =>
  (device) => {
    const { connected } = device.remembered
    const decision = about !== undefined && connected?.account !== about ? 'nothing' : decide(connected, said)
    return carriedOut(decision, device, typeof said === 'string' ? undefined : said.account)
  }

/** The account that waits for the user's answer on a device, if one does. */
const waitingOn = (connected: Connected | undefined): Account | undefined => (typeof connected?.session === 'object' ? connected.session.waiting : undefined)

/**
 * The user lets the account that waits take the device over (rule A10): the earlier account's data is
 * removed, every record and the cursor, and the device is connected to the account that waited, in one
 * transaction. It then holds nothing, so its first run is that of a first sign-in on an empty device.
 * Gives back the account the device is connected to now, or nothing when nobody waited: then nothing
 * is done, so the answer cannot be given twice.
 */
export const takingOver: DeviceStep<Account | undefined> = ({ remembered }) => {
  const waiting = waitingOn(remembered.connected)
  if (!waiting) return { changes: [], answer: undefined }
  return { clear: true, changes: [], remembered: { arrival: remembered.arrival, connected: { account: waiting.id, email: waiting.email, session: 'holds' } }, answer: waiting }
}

/**
 * The user turns the account that waits away (rule A10): nobody waits, and the device is as it was,
 * connected to its account with the session ended. Gives back the account that waited, whose session is
 * for the caller to end, or nothing when nobody waited.
 */
export const declining: DeviceStep<Account | undefined> = (device) => {
  const waiting = waitingOn(device.remembered.connected)
  return waiting ? { ...sessionBecomes(device, 'ended'), answer: waiting } : { changes: [], answer: undefined }
}
