/**
 * What an editor or an edit state knows of the record it edits, and what it does with that when it saves
 * (rules Y12 and Y17). The exercise editor and a routine's edit state both work this way.
 */

import { useState } from 'react'
import { deviceStore } from './deviceStore'
import { hasUnreadableSwap, heldAt, type Step } from './held'
import type { Kind } from '../sync/protocol'
import { type Opened, type RecordKey, seen } from './record'

/** What whoever saves a record says with the save. */
export interface Edited {
  /** What it remembers of the record: the one it opened, or the one its last save left (rule Y12). */
  opened: Opened
  /** Whether it has unsaved changes, as it says itself for its warning on leaving (rule Y17). */
  changed: boolean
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
 * What an editor or an edit state remembers of the record it edits (rule Y12): the record as it was when
 * the editor opened, whatever arrives after that. The second value is for the editor to remember the
 * record anew, with what its own save gave back.
 */
export const useOpened = (kind: Kind, id: string) => useState(() => openedNow({ kind, id }))
