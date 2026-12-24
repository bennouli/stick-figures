/**
 * What an editor or an edit state knows of the record it edits, and what it does with that when it saves
 * (rules D10, Y12 and Y17). The exercise editor and a routine's edit state both work this way.
 */

import { useState } from 'react'
import type { Kind } from '../sync/protocol'
import { type DeviceStore, deviceStore } from './deviceStore'
import { hasUnreadableSwap, heldAt, nameOf, type Step, takesNoSave, undoes } from './held'
import { type Opened, type RecordKey, seen } from './record'
import { useRecords, useStoreMode } from './useRecords'

/** What whoever saves a record says with the save. */
export interface Edited {
  /** What it remembers of the record: the one it opened, or the one its last save left (rule Y12). */
  opened: Opened
  /** Whether it has unsaved changes, as it says itself for its warning on leaving (rule Y17). */
  changed: boolean
  /** The id for what it saves if the record it opened does not take that (`insteadOf`). */
  instead?: string
}

/**
 * What the content of an editor or an edit state is unsaved changes on top of, when that is not what it
 * opened: the account's version of a record whose swap it shows (rules W6 and W12). `saved` null: nothing,
 * because the account has no version, so all of the content is unsaved (rule W9).
 */
export interface OnTopOf<T> {
  saved: T | null
}

/** What a save says that comes from nothing that opened a record, and has something to save: a copy that is saved as a new exercise. */
export const UNOPENED: Edited = { opened: null, changed: true }

/** What an editor that opens the record `key` now remembers of it. */
export const openedNow = (key: RecordKey): Opened => seen(heldAt(deviceStore().records(), key))

/** For each store the ids that `insteadOf` has given, each under the name of the record it is for. */
const insteads = new WeakMap<DeviceStore, Map<string, string>>()

/**
 * The id under which a save of the record `key` is stored that the record does not take (`savingEdited`). It is
 * nobody else's: `freshId` makes one that nothing has. It is the same for every editor of the record in this
 * tab until something is held under it: so several saves that wait end as one record, also when the editor was
 * closed and opened again between them (rule Y12).
 */
export function insteadOf(key: RecordKey, freshId: () => string, store = deviceStore()): string {
  const ids = insteads.get(store) ?? new Map<string, string>()
  const known = ids.get(nameOf(key))
  if (known !== undefined && !heldAt(store.records(), { ...key, id: known })) return known
  const id = freshId()
  insteads.set(store, ids.set(nameOf(key), id))
  return id
}

/**
 * The save of an editor or an edit state that opened the record `key`. `under` is the step that saves its
 * content under an id. That is the record's own, unless the record does not take the save:
 * - it has become one that this version of the app cannot read (rule D10);
 * - the save had to wait, and would undo what another tab has done to the record since (rule Y12);
 * - an earlier save is stored under `instead` already: that record is what the editor shows.
 *
 * Then it is the id `instead`, and the record stays as it is. It is decided where the save is stored, since
 * only IndexedDB may know of it. Without unsaved changes nothing is stored then: there is a record under the
 * id (rule Y17).
 */
export const savingEdited =
  (key: RecordKey, { opened, changed, instead }: Edited, under: (id: string, opened: Opened) => Step): Step =>
  (held, unreadable, shownThen) => {
    const itself = under(key.id, opened)(held, unreadable)
    if (instead === undefined) return itself
    const other = heldAt(held, { ...key, id: instead })
    const late = shownThen !== undefined && undoes(key, itself, held, shownThen)
    if (!other && !late && !takesNoSave(held, key, unreadable)) return itself
    return changed ? under(instead, seen(other))(held, unreadable) : []
  }

/**
 * Carries out the save of an editor or an edit state that remembers `opened`, which is `step`, and gives
 * what the editor remembers of the record `key` from then on. After each of its own saves it remembers
 * the record anew (rule Y12). A save that stored nothing is none of its own (rule Y17): what has arrived
 * since the editor opened is still something it has not seen, so it remembers what it remembered.
 *
 * So it does when the save has left a swap that no question can be asked about. The user does not know
 * that the content was set aside, so the next save must not end that swap: it is set aside like this one.
 */
export function saveEdited(key: RecordKey, opened: Opened, step: Step): Opened {
  const before = heldAt(deviceStore().records(), key)
  deviceStore().change(step)
  deviceStore().saved()
  const after = heldAt(deviceStore().records(), key)
  return after === before || hasUnreadableSwap(deviceStore().records(), key) ? opened : seen(after)
}

/**
 * Whether an editor or an edit state may save. It may not in a tab that is outdated: nothing is stored there
 * any more, so nothing may say that it was saved, and what is unsaved has to stay so (rule D8). This is the
 * one place that decides it. While the store runs from memory a save counts: it waits to be stored.
 */
export const useMaySave = () => useStoreMode() !== 'outdated'

/**
 * What an editor or an edit state remembers of the record it edits (rule Y12): the record as it was when
 * the editor opened, whatever arrives after that. The second value is for the editor to remember the
 * record anew, with what its own save gave back.
 */
export const useOpened = (kind: Kind, id: string) => useState(() => openedNow({ kind, id }))

/**
 * The record that an editor edits, for an editor that stays open after a save: its `id`, what the editor
 * remembers of it (`useOpened`), and the id `instead` for the next save. It begins with the record at the
 * editor's `address`. When a save was stored under `instead`, the editor goes on with that record at once,
 * also when it hears of it only after the save (rules D10 and Y12). `freshId` makes an id that nothing has.
 */
export function useEditedRecord(kind: Kind, address: string, freshId: () => string) {
  const [{ id, instead }, goOn] = useState(() => ({ id: address, instead: insteadOf({ kind, id: address }, freshId) }))
  const [opened, remember] = useOpened(kind, address)
  const savedInstead = heldAt(useRecords(), { kind, id: instead })
  if (savedInstead) {
    goOn({ id: instead, instead: insteadOf({ kind, id: instead }, freshId) })
    remember(seen(savedInstead))
  }
  return { id, instead, opened, remember }
}
