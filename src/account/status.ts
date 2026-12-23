/**
 * What the account page counts of what a device holds: how far its changes have reached the account
 * (rule Y14), what would be lost with the account's data (rule A13) or the account (rule A15), and what a first sync run added
 * (rule A11). Pure functions over the records.
 */

import { routineName } from '../routines/model'
import { contentAt, type Held, heldAt, nameOf } from '../store/held'
import { type DeviceRecord, type RecordKey, showing } from '../store/record'
import type { RejectReason } from '../sync/protocol'

/** A change the server refused: the name of its exercise or routine, and why. */
export interface Rejected {
  name: string
  reason: RejectReason
}

/** How far the changes of a device have reached its account. */
export interface Status {
  /** The exercises and routines with a change of this device's that has not reached the account. */
  unsent: number
  /** The exercises and routines with a swap: a version of this device's that was never sent. */
  swaps: number
  /** The unsent changes that the server refused, exercises first, each kind in the order of its ids. */
  rejected: Rejected[]
}

/** What an exercise or a routine is called when it has no name, or shows none. */
const UNTITLED = 'Untitled'

/** The name of an exercise or a routine as the device shows it: the exercise's title, the routine's name. */
export function nameAt(held: Held, { kind, id }: RecordKey): string {
  if (kind === 'routine') return routineName({ name: contentAt(held, 'routine', id)?.name ?? '', id, items: [] })
  return (kind === 'exercise' && contentAt(held, 'exercise', id)?.exercise.title.trim()) || UNTITLED
}

/** The records that the account page counts: exercises and routines. The settings and Keep running are records too, and are not counted (rule Y14). */
const counted = (held: Held) =>
  [...held.values()]
    .filter(({ kind }) => kind === 'exercise' || kind === 'routine')
    .sort((one, other) => (nameOf(one) < nameOf(other) ? -1 : 1))

/** How far the changes of a device that holds these records have reached its account (rules Y14 and Y8). */
export function statusOf(held: Held): Status {
  const records = counted(held)
  return {
    unsent: records.filter(({ state }) => state === 'unsent').length,
    swaps: records.filter(({ state }) => state === 'swapped').length,
    rejected: records.flatMap((record) => (record.state === 'unsent' && record.rejected ? [{ name: nameAt(held, record), reason: record.rejected }] : [])),
  }
}

/** How many changes would be lost with the account's data: the unsent exercises and routines and the swaps together (rule A13). */
export const neverSent = ({ unsent, swaps }: Pick<Status, 'unsent' | 'swaps'>) => unsent + swaps

/**
 * How many swaps are discarded when the account is deleted (rule A15): those that stand beside the account's
 * version, which is what the device keeps. A swap without one is all there is of its record, and becomes
 * the record (rule A17).
 */
export const swapsDiscarded = (held: Held) => counted(held).filter((record) => showing(record).swap === 'beside').length

/**
 * Whether the account has taken the create of a record that was made on the device without an account:
 * the record is synced, or it was saved again since and is now a change made from the account's version.
 */
const taken = (record: DeviceRecord | undefined) => record !== undefined && (record.state === 'synced' || (record.state === 'unsent' && record.base !== null))

/**
 * How many of the exercises and routines that a device `made` without an account the account has now
 * (rule A11), on what the device holds after its first sync run.
 */
export function addedTo(held: Held, made: RecordKey[]): { exercises: number; routines: number } {
  const added = made.filter((key) => taken(heldAt(held, key)))
  return { exercises: added.filter(({ kind }) => kind === 'exercise').length, routines: added.filter(({ kind }) => kind === 'routine').length }
}
