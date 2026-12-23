/**
 * The records a device holds, taken together, and the changes that are made to them.
 *
 * A change is a step: a pure function from the records as they are held to the records that are to be
 * held in their place. It reads no clock and makes no id, so that it gives the same answer wherever it is
 * carried out: at once on what a tab shows, and then on what IndexedDB holds (rule D11).
 */

import type { Content, Kind } from '../sync/protocol'
import { type Contents, parseContent } from './content'
import { type DeviceRecord, discard, type Opened, type RecordKey, remove, save, seen, shown } from './record'

/** The records a device holds, each under the name `nameOf` gives its key. */
export type Held = ReadonlyMap<string, DeviceRecord>

/** One name for one record. A kind has no slash in it, so two keys never share a name. */
export const nameOf = ({ kind, id }: RecordKey) => `${kind}/${id}`

/** The record held under a key, if there is one. */
export const heldAt = (held: Held, key: RecordKey) => held.get(nameOf(key))

/** What is to be held under a key from now on. undefined: nothing. */
export type Change = [key: RecordKey, record: DeviceRecord | undefined]

/** A change to the records, said as a function of the records it is made to. */
export type Step = (held: Held) => Change[]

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
  (held) => {
    const changes: Change[] = []
    for (const step of steps) changes.push(...step(applied(held, changes)))
    return changes
  }

/** Whether the record is there for the user: it is held, and it shows something. */
const isThere = (record: DeviceRecord | undefined) => record !== undefined && shown(record) !== null

/**
 * The user saves `doc` as the record `key`, from an editor or an edit state that remembers `opened` (rule
 * Y12). `now` is the device's clock at the save.
 *
 * `changed` is whether the editor has unsaved changes, as it says itself. A save without any stores
 * nothing for a record that is there: no unsent change is made, and no swap is ended (rule Y17). A record
 * that is not there is made by it like by any save.
 */
export const saving =
  (key: RecordKey, doc: Content, opened: Opened, now: number, changed = true): Step =>
  (held) =>
    changed || !isThere(heldAt(held, key)) ? [[key, save(heldAt(held, key), key, doc, opened, now)]] : []

/**
 * `doc` becomes the content of the record `key`, whatever the record holds: the save of something that has
 * no editor, where the last save counts.
 */
export const setting =
  (key: RecordKey, doc: Content, now: number): Step =>
  (held) => [[key, save(heldAt(held, key), key, doc, seen(heldAt(held, key)), now)]]

/** The user deletes the record `key`. */
export const removing =
  (key: RecordKey, now: number): Step =>
  (held) => [[key, remove(heldAt(held, key), now)]]

/** The user discards the swap of the record `key` (rules W8 and W9). */
export const discarding =
  (key: RecordKey): Step =>
  (held) => [[key, discard(heldAt(held, key))]]

/** What the record `key` shows, when it is there and its content passes the parser of its kind (rule D10). */
export function contentAt<K extends Kind>(held: Held, kind: K, id: string): Contents[K] | undefined {
  const record = heldAt(held, { kind, id })
  const content = record ? parseContent[kind](shown(record)) : undefined
  return content?.ok ? content.value : undefined
}

/** The ids of the records of a kind, in the order every device lists them in: the one IndexedDB keeps its keys in. */
const idsOf = (held: Held, kind: Kind) =>
  [...held.values()]
    .filter((record) => record.kind === kind)
    .map((record) => record.id)
    .sort()

/**
 * What the records of a kind show, each with its record's id. A record that shows nothing, or whose
 * content does not pass the parser of its kind, is left out (rule D10).
 *
 * The order is that of the ids: the same on every device, before and after a reload, and unchanged by a
 * save.
 */
export function contentsOf<K extends Kind>(held: Held, kind: K): Array<{ id: string; content: Contents[K] }> {
  return idsOf(held, kind).flatMap((id) => {
    const content = contentAt(held, kind, id)
    return content ? [{ id, content }] : []
  })
}
