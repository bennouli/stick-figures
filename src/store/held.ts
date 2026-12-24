/**
 * The records a device holds, taken together, and the changes that are made to them.
 *
 * A change is a step: a pure function from the records as they are held to the records that are to be
 * held in their place. It reads no clock and makes no id, so that it gives the same answer wherever it is
 * carried out: at once on what a tab shows, and then on what IndexedDB holds (rule D11).
 */

import { type Content, type Kind, sameContent } from '../sync/protocol'
import { type Contents, parseContent } from './content'
import { type DeviceRecord, discard, type Opened, type RecordKey, remove, save, seen, showing, shown } from './record'

/** The records a device holds, each under the name `nameOf` gives its key. */
export type Held = ReadonlyMap<string, DeviceRecord>

/** One name for one record. A kind has no slash in it, so two keys never share a name. */
export const nameOf = ({ kind, id }: RecordKey) => `${kind}/${id}`

/** The record held under a key, if there is one. */
export const heldAt = (held: Held, key: RecordKey) => held.get(nameOf(key))

/** What is to be held under a key from now on. undefined: nothing. */
export type Change = [key: RecordKey, record: DeviceRecord | undefined]

/**
 * A change to the records, said as a function of the records it is made to. `unreadable` names what is
 * stored beside them and is no record that this version of the app can read: it is there, too.
 *
 * `shownThen` is given to a change that had to wait because the device could store nothing: the records as
 * the tab showed them when the user made it. What another tab has changed since is newer (`undoes`).
 */
export type Step = (held: Held, unreadable: ReadonlySet<string>, shownThen?: Held) => Change[]

/** The records after the changes. The same records when the changes change nothing. */
export function applied(held: Held, changes: Change[]): Held {
  const real = changes.filter(([key, record]) => heldAt(held, key) !== record)
  if (real.length === 0) return held
  const next = new Map(held)
  for (const [key, record] of real) {
    if (record) next.set(nameOf(key), record)
    else next.delete(nameOf(key))
  }
  return next
}

/** Makes one step of several. Each is made to the records as the ones before it leave them. */
export const together =
  (...steps: Step[]): Step =>
  (held, unreadable, shownThen) => {
    const changes: Change[] = []
    for (const step of steps) changes.push(...step(applied(held, changes), unreadable, shownThen))
    return changes
  }

/** What a record holds that a user saved: its content, or both versions of a swapped one. null: nothing, as where there is no record or a deleted one. */
const contentsIn = (record: DeviceRecord | undefined) => (record?.state === 'swapped' ? [record.account?.doc ?? null, record.swap.doc] : [record?.doc ?? null])

/**
 * Whether `changes`, which had to wait, would undo what another tab has done to the record `key` since (rule
 * Y12): the record holds something that they take away and that it did not hold in `shownThen`. That it was
 * deleted counts too. What only a sync run did to it, without changing its content, is nothing to undo, and
 * neither is a version of the account's that a save is set aside beside.
 *
 * The contents are compared, and no times: a record can carry the clock of another device.
 */
export function undoes(key: RecordKey, changes: Change[], held: Held, shownThen: Held) {
  const kept = [applied(held, changes), shownThen].flatMap((records) => contentsIn(heldAt(records, key)))
  return contentsIn(heldAt(held, key)).some((content) => !kept.some((other) => sameContent(content, other)))
}

/** A change of the record `key` that does nothing when it had to wait and would undo what another tab has done since. */
const givingWay =
  (key: RecordKey, change: (held: Held) => Change[]): Step =>
  (held, _unreadable, shownThen) => {
    const changes = change(held)
    return shownThen && undoes(key, changes, held, shownThen) ? [] : changes
  }

/**
 * Whether there is something under a key that a save without unsaved changes would only replace: a record
 * that shows something, or a swap. A swap is there also when the account has no version of the record.
 */
const isThere = (record: DeviceRecord | undefined) => record !== undefined && (record.state === 'swapped' || shown(record) !== null)

/**
 * The user saves `doc` as the record `key`, from an editor or an edit state that remembers `opened` (rule
 * Y12). `now` is the device's clock at the save.
 *
 * `changed` is whether the editor has unsaved changes, as it says itself. A save without any stores
 * nothing for a record that is there: no unsent change is made, and no swap is ended or replaced (rule
 * Y17). That holds for every swap, whatever has become of the account's version since the editor opened: a
 * save that is to end one comes from an editor that shows the swap as unsaved changes (rules W6 and W9). A
 * record that is not there is made by it like by any save.
 *
 * Whether the save had to wait makes no difference here: `savingEdited` decides under which id it is stored then.
 */
export const saving =
  (key: RecordKey, doc: Content, opened: Opened, now: number, changed = true): Step =>
  (held) =>
    changed || !isThere(heldAt(held, key)) ? [[key, save(heldAt(held, key), key, doc, opened, now)]] : []

/**
 * `doc` becomes the content of the record `key`, whatever the record holds: the save of something that has
 * no editor, where the last save counts.
 */
export const setting = (key: RecordKey, doc: Content, now: number): Step => givingWay(key, (held) => [[key, save(heldAt(held, key), key, doc, seen(heldAt(held, key)), now)]])

/** The user deletes the record `key`, and with it the records `along`, which are nothing without it. */
export const removing = (key: RecordKey, now: number, ...along: RecordKey[]): Step => givingWay(key, (held) => [key, ...along].map((each): Change => [each, remove(heldAt(held, each), now)]))

/** The user discards the swap of the record `key` (rules W8 and W9). */
export const discarding = (key: RecordKey): Step => givingWay(key, (held) => [[key, discard(heldAt(held, key))]])

/** What the record `key` shows, when it is there and its content passes the parser of its kind (rule D10). */
export function contentAt<K extends Kind>(held: Held, kind: K, id: string): Contents[K] | undefined {
  const record = heldAt(held, { kind, id })
  const content = record ? parseContent[kind](shown(record)) : undefined
  return content?.ok ? content.value : undefined
}

/** The records of a kind, in the order every device lists them in: that of their ids, which is the one IndexedDB keeps its keys in. */
const recordsOf = (held: Held, kind: Kind) => [...held.values()].filter((record) => record.kind === kind).sort((a, b) => (a.id < b.id ? -1 : 1))

/** A record's entry in its own catalog: the Exercises list for an exercise, the Routines catalog for a routine. */
export interface Listed<K extends Kind> {
  id: string
  /** What the entry shows of the record. */
  content: Contents[K]
  /**
   * The record has a swap, so the entry carries the mark (rule W3). `beside`: `content` is the account's
   * version, as everywhere. `alone`: the account has no version, so `content` is the swap, and the record
   * is in this list only: in no picker and in no routine (rule W2).
   */
  swap?: 'beside' | 'alone'
}

/**
 * The entries of the catalog of a kind, each with its record's id. A record that shows nothing, or whose
 * content does not pass the parser of its kind, is left out (rule D10).
 *
 * The order is that of the ids: the same on every device, before and after a reload, and unchanged by a
 * save.
 */
export function listedOf<K extends Kind>(held: Held, kind: K): Array<Listed<K>> {
  return recordsOf(held, kind).flatMap((record) => {
    const { doc, swap } = showing(record)
    const content = parseContent[kind](doc)
    if (!content.ok) return []
    const entry = { id: record.id, content: content.value }
    return [swap ? { ...entry, swap } : entry]
  })
}

/**
 * What the records of a kind show wherever records are shown (rule W1), each with its record's id: the
 * entries of the kind's catalog without those that are listed there only.
 */
export function contentsOf<K extends Kind>(held: Held, kind: K): Array<{ id: string; content: Contents[K] }> {
  return listedOf(held, kind).flatMap(({ id, content, swap }) => (swap === 'alone' ? [] : [{ id, content }]))
}

/** One version of a record as the swap question shows it: its content, and when it was saved. */
export interface Version<T> {
  content: T
  savedAt: number
}

/**
 * What the swap question asks about (rules W4 and W9): this device's version, which is the swap, and the
 * account's. `account` null: the account has no version, because it deleted the record. `deletedAt` is
 * when it did, or null when the account has no trace of that left.
 */
export type Swap<T> = { device: Version<T> } & ({ account: Version<T> } | { account: null; deletedAt: number | null })

/** A version as far as this version of the app can read its content (rule D10). */
function versionOf<K extends Kind>(kind: K, { doc, savedAt }: { doc: unknown; savedAt: number }): Version<Contents[K]> | undefined {
  const content = parseContent[kind](doc)
  return content.ok ? { content: content.value, savedAt } : undefined
}

/**
 * The swap of the record `key`, as the question asks about it. Nothing when the record has no swap, and
 * when this version of the app cannot read one of the two versions: then there is nothing it could open.
 */
export function swapAt<K extends Kind>(held: Held, kind: K, id: string): Swap<Contents[K]> | undefined {
  const record = heldAt(held, { kind, id })
  if (record?.state !== 'swapped') return undefined
  const device = versionOf(kind, record.swap)
  if (!device) return undefined
  if (record.account === null || record.account.doc === null) return { device, account: null, deletedAt: record.account?.savedAt ?? null }
  const account = versionOf(kind, record.account)
  return account && { device, account }
}

/**
 * Whether the record `key` has a swap that no question can be asked about, because this version of the app
 * cannot read one of its two versions (rules W4 and W13). The user knows nothing of such a swap, so
 * saving must not end it: no editor and no edit state opens on it (`toEdit`), and one that is open already
 * does not take it for seen (rule Y12).
 */
export const hasUnreadableSwap = (held: Held, { kind, id }: RecordKey) => heldAt(held, { kind, id })?.state === 'swapped' && swapAt(held, kind, id) === undefined

/**
 * What may be edited of `found`, which is what the record `key` shows. Nothing when the record has a swap
 * that no question can be asked about: its content can be looked at, and a copy of it can be edited, but a
 * save under its id would end a swap the user knows nothing of (rules E11 and W13).
 */
export const toEdit = <T>(held: Held, key: RecordKey, found: T | undefined) => (hasUnreadableSwap(held, key) ? undefined : found)

/** What a save onto the record would replace: a change that waits to be sent, or what is set aside. Of a record that shows the account's version it replaces nothing: there it is set aside itself. */
function replacedBySave(record: DeviceRecord | undefined): Content | null {
  if (record?.state === 'unsent') return record.doc
  return record?.state === 'swapped' ? record.swap.doc : null
}

/**
 * Whether a save from an editor that is open on the record `key` has to be stored under another id, because
 * the record has become one that this version of the app cannot read (rule D10). It would not be stored in
 * the place of a record that cannot be read as a whole, and it would end what a newer version of the app has
 * saved, when that is the content it replaces.
 */
export function takesNoSave(held: Held, key: RecordKey, unreadable: ReadonlySet<string>) {
  const replaced = replacedBySave(heldAt(held, key))
  return unreadable.has(nameOf(key)) || (replaced !== null && !parseContent[key.kind](replaced).ok)
}
