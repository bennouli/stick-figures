/**
 * What a device holds for one record, and what the user's own actions make of it.
 *
 * Everything here is a pure function over `DeviceRecord`: it reads no clock, no storage and no network.
 * The device store carries these functions out on what IndexedDB holds (rule D11). `save`, `remove` and
 * `discard` are the transitions a user causes. A sync run causes `send`, `answer`, `receive` and
 * `notInLive`, and the end of an account `forget`. None of them makes a mutation id or an arrival number:
 * both are handed in.
 */

import {
  type AccountVersion,
  type ChangedRecord,
  type Content,
  contentSize,
  type Kind,
  KINDS,
  MAX_CONTENT_BYTES,
  type Mutation,
  type Parsed,
  parseAccountVersion,
  parseMutation,
  type PushAnswer,
  REJECT_REASONS,
  type RejectReason,
  sameContent,
} from '@/sync/protocol'

/** Which record: its kind and its id. */
export interface RecordKey {
  kind: Kind
  id: string
}

/** A record that shows the account's version, with nothing of this device's waiting. */
interface Synced {
  state: 'synced'
  doc: Content
  savedAt: number
  /** The account's version that `doc` is. */
  base: number
}

/** A record with a change of this device's that has not reached the account. `doc` null: a delete that waits to be sent. */
interface Unsent {
  state: 'unsent'
  doc: Content | null
  savedAt: number
  /** The version this change was made from. null: the account never had the record. */
  base: number | null
  /** The one mutation that is on its way and not yet answered. */
  sent?: Mutation
  /** The server refused this content, and why. */
  rejected?: RejectReason
}

/** A record with a swap: the account's version is shown, this device's is set aside. */
interface Swapped {
  state: 'swapped'
  /** null, or a version without content: the rules call both a swap with no account's version. */
  account: AccountVersion | null
  swap: { doc: Content; savedAt: number }
}

/**
 * What a device holds for one record. A swap and an unsent change never exist for the same record at once:
 * the union cannot hold both.
 *
 * `arrival` is a number from the counter the device keeps for all its records. The counter only goes up and
 * its first number is 1. A record gets a new one when an arrival adds it and each time the account's
 * version replaces what the device shows for it. A record the user made on this device has 0 until then.
 */
export type DeviceRecord = RecordKey & { arrival: number } & (Synced | Unsent | Swapped)

/** What an editor or an edit state remembers of the record it opened. null: there was no record. */
export type Opened = { arrival: number } | null

/** What an editor that opens the record now remembers of it. */
export const seen = (record: DeviceRecord | undefined): Opened => (record ? { arrival: record.arrival } : null)

/**
 * Whether the record is one that no account ever had: a change of this device's that was made from nothing
 * and is not on its way to an account. Every other record holds something of an account: a version number
 * of the account's, its content, or a mutation that may have reached it.
 */
export const ofNoAccount = (record: DeviceRecord) => record.state === 'unsent' && record.base === null && !record.sent

/**
 * What the user sees of a record outside the swap question, and where (rules W1 to W3).
 *
 * - No `swap`: its content, wherever records are shown. null: nothing, because its delete waits to be sent.
 * - `swap` is `beside`: the account's version, wherever records are shown. The swap is set aside beside
 *   it, so the record's entry in its own catalog carries the mark.
 * - `swap` is `alone`: the account has no version, so all there is to show is the swap. It is shown in the
 *   record's own catalog only, with the mark: in no picker and in no routine.
 */
export type Showing = { doc: Content | null; swap?: undefined } | { doc: Content; swap: 'beside' | 'alone' }

/** What a record shows, where, and whether its entry carries the mark. This is the one place that decides it. */
export function showing(record: DeviceRecord): Showing {
  if (record.state !== 'swapped') return { doc: record.doc }
  const account = record.account?.doc ?? null
  return account === null ? { doc: record.swap.doc, swap: 'alone' } : { doc: account, swap: 'beside' }
}

/**
 * What a record shows wherever records are shown: in the lists, the catalogs, the exercise picker, the
 * routine sheet and practising (rule W1). null: nothing, because its delete waits to be sent or the account
 * has no version of it.
 */
export function shown(record: DeviceRecord): Content | null {
  const { doc, swap } = showing(record)
  return swap === 'alone' ? null : doc
}

/** The same record with a change of this device's, made from `base`, in place of whatever it held. */
const unsent = ({ kind, id, arrival }: DeviceRecord, doc: Content | null, now: number, base: number | null, sent?: Mutation): DeviceRecord => ({
  kind,
  id,
  arrival,
  state: 'unsent',
  doc,
  savedAt: now,
  base,
  ...(sent && { sent }),
})

/** The version of the account's that a change to a swapped record is made from. null: it has none, so the change makes the record anew. */
const versionShown = (account: AccountVersion | null) => (account === null || account.doc === null ? null : account.version)

/**
 * The record after the user saved `doc` from an editor or an edit state that remembers `opened` (rules
 * Y12 and W7). `held` is the record as the device holds it now, `key` says which record that is.
 *
 * - No record: it is made anew, as one the account never had.
 * - Unsent: it takes the save, whatever was opened. On one device the last save counts. What is on its way
 *   stays on its way (rule Y4), and a refusal is forgotten, so that the record is sent again (rule Y8).
 *   That holds for a delete that waits to be sent too: the save takes its place.
 * - Synced, and that is what was opened: an unsent change made from the account's version.
 * - Synced, but it has changed since: a conflict on the device. The saved content becomes the swap.
 * - Swapped, and that is what was opened: the swap ends, and the save is an unsent change made from the
 *   account's version that the question showed.
 * - Swapped, but it has changed since: the saved content becomes the swap.
 */
export function save(held: DeviceRecord | undefined, key: RecordKey, doc: Content, opened: Opened, now: number): DeviceRecord {
  if (!held) return { kind: key.kind, id: key.id, arrival: 0, state: 'unsent', doc, savedAt: now, base: null }
  if (held.state === 'unsent') return unsent(held, doc, now, held.base, held.sent)
  const swap = { doc, savedAt: now }
  if (opened?.arrival !== held.arrival) return held.state === 'swapped' ? { ...held, swap } : swappedFrom(held, swap)
  return unsent(held, doc, now, held.state === 'swapped' ? versionShown(held.account) : held.base)
}

/** A synced record with a swap set aside: what it held becomes the account's side. */
const swappedFrom = ({ kind, id, arrival, base, doc, savedAt }: RecordKey & { arrival: number } & Synced, swap: Swapped['swap']): DeviceRecord => ({
  kind,
  id,
  arrival,
  state: 'swapped',
  account: { version: base, doc, savedAt },
  swap,
})

/**
 * The record after the user deleted it, or undefined when nothing of it is left on the device (the terms
 * of the spec, and rule W15).
 *
 * - A record the account never had, with nothing on its way, is simply removed.
 * - A record the account has becomes a delete that waits to be sent, made from the account's version.
 *   What is on its way stays on its way.
 * - A swapped record loses its swap with it: a delete made from the account's version, or the plain
 *   removal of the record when the account has none.
 */
export function remove(held: DeviceRecord | undefined, now: number): DeviceRecord | undefined {
  if (!held) return undefined
  if (held.state === 'swapped') return deleteFrom(held, versionShown(held.account), now)
  if (held.state === 'synced') return unsent(held, null, now, held.base)
  if (ofNoAccount(held)) return undefined
  return held.doc === null ? held : unsent(held, null, now, held.base, held.sent)
}

const deleteFrom = (held: DeviceRecord, base: number | null, now: number) => (base === null ? undefined : unsent(held, null, now, base))

/**
 * The record after the user discarded its swap (rules W8 and W9), or undefined when nothing of it is left
 * on the device.
 *
 * - The swap ends: the record is synced at the account's version. That version was shown before, so the
 *   record keeps its arrival.
 * - A swap with no account's version was all there was of the record: it is removed.
 * - A record without a swap stays as it is.
 */
export function discard(held: DeviceRecord | undefined): DeviceRecord | undefined {
  if (held?.state !== 'swapped') return held
  const live = withContent(held.account)
  return live && syncedAt(held, live, held.arrival)
}

/**
 * The record once the device forgets the account it belongs to (rule A17): one that no account ever had, or
 * undefined when nothing of it is left on the device. It keeps what it showed (`showing`), the time that was
 * saved, and its arrival, so an editor that is open on it goes on as before. Nothing is on its way any more,
 * and no refusal of the account's counts.
 *
 * - Synced, or unsent: its content stays.
 * - A delete that waited to be sent is carried out: the record is removed.
 * - Swapped: the account's version stays, and the swap is discarded. A swap with no account's version was
 *   all there was of the record: the swap becomes the record.
 */
export function forget(held: DeviceRecord): DeviceRecord | undefined {
  const { doc, savedAt } = held.state === 'swapped' ? (withContent(held.account) ?? held.swap) : held
  return doc === null ? undefined : unsent(held, doc, savedAt, null)
}

// What a sync run makes of a record.

/** A record as far as it does not depend on its state: which one it is, and its arrival. */
type Named = RecordKey & { arrival: number }

/** A record with a change of this device's. */
type UnsentRecord = Named & Unsent

/** A version of the account's that has content: one that is not deleted. */
type Live = AccountVersion & { doc: Content }

/** The account's version when it has content. Nothing: the account deleted the record, or has no trace of it. */
const withContent = (account: AccountVersion | null): Live | undefined => (account !== null && account.doc !== null ? { ...account, doc: account.doc } : undefined)

/** The record showing a version of the account's, with nothing of this device's waiting, under the arrival given. */
const syncedAt = ({ kind, id }: RecordKey, { version, doc, savedAt }: Live, arrival: number): DeviceRecord => ({ kind, id, arrival, state: 'synced', doc, savedAt, base: version })

/**
 * The record with what it holds now as a change made from `base`, and with nothing on its way. Nothing is
 * left of a delete of a record that the account does not have: there is nothing to send.
 */
const waiting = (held: UnsentRecord, base: number | null): DeviceRecord | undefined => (held.doc === null && base === null ? undefined : unsent(held, held.doc, held.savedAt, base))

/** Whether the record was saved again, or deleted, after the mutation was made: it no longer holds what the mutation carries. */
const changedSince = (held: UnsentRecord, sent: Mutation) => !sameContent(held.doc, sent.doc)

/**
 * The record when it is sent (rules Y4 and Y8). The mutation that goes out for it is the `sent` of what
 * comes back; a record that comes back without one is not sent.
 *
 * - A record with no change of this device's has nothing to send.
 * - A mutation that is on its way stays as it is, and goes out again.
 * - A record that was rejected as too large or as invalid is not sent again until it is saved again, which
 *   takes the refusal off it (`save`). One the account was too full for is sent again.
 * - A content over the limit never goes out: the record is marked as too large here.
 * - Otherwise the record gets its mutation, under `mutationId`, made from what it holds. A mutation that no
 *   server can take, because the record's id is none a mutation may carry, never goes out either: the
 *   record is marked as invalid here. So what is stored as on its way is always a mutation that parses.
 */
export function send(held: DeviceRecord, mutationId: string): DeviceRecord {
  if (held.state !== 'unsent' || held.sent) return held
  if (held.rejected === 'too-large' || held.rejected === 'invalid') return held
  if (held.doc !== null && contentSize(held.doc) > MAX_CONTENT_BYTES) return { ...held, rejected: 'too-large' }
  const { kind, id, base, doc, savedAt } = held
  const mutation = { mutationId, kind, id, base, doc, savedAt }
  return parseMutation(mutation).ok ? { ...held, sent: mutation } : { ...held, rejected: 'invalid' }
}

/** What the answer to a mutation makes of its record. */
export interface Answered {
  /** The record from now on. undefined: nothing of it is left on the device. */
  record: DeviceRecord | undefined
  /** The delete of the record was dropped because the account has a newer edit. The user is told that it was kept (rule Y6). */
  kept: boolean
}

const quietly = (record: DeviceRecord | undefined): Answered => ({ record, kept: false })

/**
 * The record once the account holds what its mutation asked for, as `account` (rule Y5). A record that was
 * saved again or deleted in the meantime stays unsent, now made from that version: from nothing when the
 * mutation was a delete, so that what was saved over it is a record the account never had. Otherwise it is
 * synced at that version, or removed when the mutation was a delete. Its arrival stays.
 */
function reached(held: UnsentRecord, sent: Mutation, account: AccountVersion | null): DeviceRecord | undefined {
  if (changedSince(held, sent)) return waiting(held, versionShown(account))
  const live = withContent(account)
  return live && syncedAt(held, live, held.arrival)
}

/**
 * The record after the server refused its mutation (rule Y8): unsent, with nothing on its way, and saying
 * why. A record that was saved again or deleted in the meantime does not say so: what it holds now was not
 * refused.
 */
function refused(held: UnsentRecord, sent: Mutation, reason: RejectReason): DeviceRecord | undefined {
  if (changedSince(held, sent)) return waiting(held, held.base)
  const { sent: _answered, ...rest } = held
  return { ...rest, rejected: reason }
}

/** The kinds whose conflict never makes a swap: the account's version wins (rule Y7). */
const takesTheAccounts = (kind: Kind) => kind === 'settings' || kind === 'routine-prefs'

/**
 * The record after a conflict, read with what the device holds for it now (the table of rule Y6, and
 * rule Y7). `arrival` is the number it gets when what it shows is replaced by the account's version.
 */
function conflicting(held: UnsentRecord, current: AccountVersion | null, arrival: number): Answered {
  const live = withContent(current)
  if (takesTheAccounts(held.kind)) return quietly(live && syncedAt(held, live, arrival))
  if (held.doc === null) return { record: live && syncedAt(held, live, arrival), kept: live !== undefined }
  if (live && sameContent(live.doc, held.doc)) return quietly(syncedAt(held, live, held.arrival))
  const { kind, id, doc, savedAt } = held
  return quietly({ kind, id, arrival, state: 'swapped', account: current, swap: { doc, savedAt } })
}

/**
 * The record after the server answered the mutation `mutationId` (rules Y5 to Y8 and Y15). `arrival` is a
 * new arrival number: the record has it afterwards when the answer replaced what it shows.
 *
 * - An answer for a mutation that is not the one on its way is dropped: the record stays as it is.
 * - `ok`: the account holds what the mutation carried, at that version (`reached`).
 * - `conflict` while the account holds the same content as the mutation carried is no conflict: the
 *   mutation was applied and its answer was lost, so it counts as `ok` at the account's version. That holds
 *   for every kind, and for a delete when the account has no content for the record.
 * - Any other `conflict` is settled by `conflicting`.
 * - `rejected`: see `refused`.
 *
 * Whatever the answer, the mutation is no longer on its way afterwards.
 */
export function answer(held: DeviceRecord | undefined, mutationId: string, given: PushAnswer, arrival: number): Answered {
  if (held?.state !== 'unsent' || held.sent?.mutationId !== mutationId) return quietly(held)
  const { sent } = held
  if (given.status === 'rejected') return quietly(refused(held, sent, given.reason))
  if (given.status === 'ok') return quietly(reached(held, sent, { version: given.version, doc: sent.doc, savedAt: sent.savedAt }))
  const theSame = sameContent(given.current?.doc ?? null, sent.doc)
  return theSame ? quietly(reached(held, sent, given.current)) : conflicting(held, given.current, arrival)
}

/** A swapped record after a version of the account's arrived that is above the one it has. */
function receivedBySwapped(held: Named & Swapped, account: AccountVersion, arrival: number): DeviceRecord {
  const live = withContent(account)
  if (live && sameContent(live.doc, held.swap.doc)) return syncedAt(held, live, arrival)
  return { ...held, arrival, account }
}

/**
 * Whether a version of the account's is above the one the device has for a record with no change of its
 * own. Every version is above none: a swapped record whose account has no trace of it.
 */
const isAbove = (version: number, held: Named & (Synced | Swapped)) => (held.state === 'synced' ? version > held.base : held.account === null || version > held.account.version)

/**
 * The record after a version of it arrived from the account (the table of rule Y9). `held` is what the
 * device holds for it, if anything; `arrival` is a new arrival number, which the record has afterwards
 * when it was added or when what it shows was replaced.
 *
 * - Nothing held: the record is added as synced. A deleted one is ignored.
 * - Unsent: nothing happens. The next send decides.
 * - A version that is not above the one the device has is ignored.
 * - Synced: it is replaced by the account's version. A deleted one removes it.
 * - Swapped: the account's side is replaced. If the account's content is now the same as the swap, the
 *   swap ends and the record is synced.
 */
export function receive(held: DeviceRecord | undefined, { kind, id, ...account }: ChangedRecord, arrival: number): DeviceRecord | undefined {
  const live = withContent(account)
  if (!held) return live && syncedAt({ kind, id }, live, arrival)
  if (held.state === 'unsent' || !isAbove(account.version, held)) return held
  if (held.state === 'swapped') return receivedBySwapped(held, account, arrival)
  return live && syncedAt(held, live, arrival)
}

/**
 * The record when the account no longer names it among its live ones (rule Y10): the account deleted it,
 * and the deletion mark is already cleaned up.
 *
 * - A synced record is removed.
 * - A swapped record whose account's version is not a deleted one loses it, and stays as a swap with none.
 * - Anything else stays as it is: for an unsent record the next send decides.
 */
export function notInLive(held: DeviceRecord): DeviceRecord | undefined {
  if (held.state === 'synced') return undefined
  return held.state === 'swapped' && versionShown(held.account) !== null ? { ...held, account: null } : held
}

// Reading a stored record. IndexedDB is outside: what comes out of it is read here once.

const failed: Parsed<never> = Object.freeze({ ok: false })
const parsed = <T>(value: T): Parsed<T> => ({ ok: true, value })

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
/** The fields of what was stored. What is no object has none, so every check of a field fails. */
export const fieldsOf = (value: unknown): Record<string, unknown> => (isObject(value) ? value : {})

const isKind = (value: unknown): value is Kind => KINDS.some((kind) => kind === value)
const isId = (value: unknown): value is string => typeof value === 'string' && value !== ''
/** A version or an arrival: a whole number of at least 0. */
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
/** A content: anything but null. What was left out is no content. */
const isContent = (value: unknown): value is Content => value !== undefined && value !== null
/** A content, or null for a delete. What was left out is neither. */
const isDoc = (value: unknown): value is Content | null => value !== undefined
const isBase = (value: unknown): value is number | null => value === null || isCount(value)
const isRejectReason = (value: unknown): value is RejectReason => REJECT_REASONS.some((reason) => reason === value)

function parseSynced(value: Record<string, unknown>): Parsed<Synced> {
  const { doc, savedAt, base } = value
  return isContent(doc) && isTime(savedAt) && isCount(base) ? parsed({ state: 'synced', doc, savedAt, base }) : failed
}

/** The mutation that is on its way for the record `key`, when there is one. One for another record is none. */
function parseSent(value: unknown, key: RecordKey): Parsed<Mutation | undefined> {
  if (value === undefined) return parsed(undefined)
  const mutation = parseMutation(value)
  return mutation.ok && mutation.value.kind === key.kind && mutation.value.id === key.id ? mutation : failed
}

function parseUnsent(value: Record<string, unknown>, key: RecordKey): Parsed<Unsent> {
  const { doc, savedAt, base, rejected } = value
  const sent = parseSent(value.sent, key)
  if (!isDoc(doc) || !isTime(savedAt) || !isBase(base) || !sent.ok) return failed
  if (rejected !== undefined && !isRejectReason(rejected)) return failed
  return parsed({ state: 'unsent', doc, savedAt, base, ...(sent.value && { sent: sent.value }), ...(rejected && { rejected }) })
}

function parseSwapped(value: Record<string, unknown>): Parsed<Swapped> {
  const account = value.account === null ? parsed(null) : parseAccountVersion(value.account)
  const { doc, savedAt } = fieldsOf(value.swap)
  return account.ok && isContent(doc) && isTime(savedAt) ? parsed({ state: 'swapped', account: account.value, swap: { doc, savedAt } }) : failed
}

/** What a record holds in the state it says it is in. */
function parseState(value: Record<string, unknown>, key: RecordKey): Parsed<Synced | Unsent | Swapped> {
  if (value.state === 'synced') return parseSynced(value)
  if (value.state === 'unsent') return parseUnsent(value, key)
  return value.state === 'swapped' ? parseSwapped(value) : failed
}

/**
 * Reads a record as IndexedDB holds it. Its content is taken as it is: whether that can be shown is the
 * question of the parser of its kind (rule D10). What does not parse here was not written by this version
 * of the app, and is left alone.
 */
export function parseDeviceRecord(value: unknown): Parsed<DeviceRecord> {
  const fields = fieldsOf(value)
  const { kind, id, arrival } = fields
  if (!isKind(kind) || !isId(id) || !isCount(arrival)) return failed
  const state = parseState(fields, { kind, id })
  return state.ok ? parsed({ kind, id, arrival, ...state.value }) : failed
}
