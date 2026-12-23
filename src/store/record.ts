/**
 * What a device holds for one record, and what the user's own actions make of it.
 *
 * Everything here is a pure function over `DeviceRecord`: it reads no clock, no storage and no network.
 * The device store carries these functions out on what IndexedDB holds (rule D11). A sync run adds its own
 * transitions here (send, answer, receive, discard); `save` and `remove` are the two a user causes.
 */

import {
  type AccountVersion,
  type Content,
  type Kind,
  KINDS,
  type Mutation,
  type Parsed,
  parseAccountVersion,
  parseMutation,
  REJECT_REASONS,
  type RejectReason,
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

/** What a record shows. null: nothing, because its delete waits to be sent or the account has no version of it. */
export function shown(record: DeviceRecord): Content | null {
  return record.state === 'swapped' ? (record.account?.doc ?? null) : record.doc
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
  if (held.base === null && !held.sent) return undefined
  return held.doc === null ? held : unsent(held, null, now, held.base, held.sent)
}

const deleteFrom = (held: DeviceRecord, base: number | null, now: number) => (base === null ? undefined : unsent(held, null, now, base))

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
