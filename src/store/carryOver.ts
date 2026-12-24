/**
 * The carry-over from localStorage (rules D5 to D7). Before the device store, the user's exercises and
 * routines and the editor's two settings were kept in localStorage. At every start the app carries over what
 * it finds there into the store, and then removes it. In practice that happens once. It is checked at every
 * start because a tab that still runs the old version of the app can write the old keys again.
 *
 * Once an account's data was removed from the device, nothing is carried over any more (rule A14): such a tab
 * was open before the removal, and what it writes is what it knew then.
 */

import { type Content, fieldsOf, isNonEmptyText } from '../sync/protocol'
import type { DeviceStore } from './deviceStore'
import { type Change, type Held, heldAt, type Step, together } from './held'
import { type RecordKey, save } from './record'
import { countWrittenDown } from './removalCount'
import { USER_SETTINGS } from './userSettings'

const EXERCISES = 'stick-figures.exercises'
const ROUTINES = 'stick-figures.routines'
const AUTOFILL = 'stick-figures.editor.autofill'
const VOICES = 'stick-figures.editor.voices'
const OLD_KEYS = [EXERCISES, ROUTINES, AUTOFILL, VOICES] as const

/** What the old keys hold, as the text that is stored. null: the key is not there. */
type Old = Record<(typeof OLD_KEYS)[number], string | null>

/** The entries of a list that was stored as text. Text that is no list has none. */
function entriesOf(text: string | null): unknown[] {
  try {
    const stored: unknown = text === null ? null : JSON.parse(text)
    return Array.isArray(stored) ? stored : []
  } catch {
    return []
  }
}

/** A record made as one the account never had, for each of `made` whose key the store does not know yet. */
const unlessKnown = (held: Held, now: number, made: Array<[RecordKey, Content]>): Change[] =>
  made.filter(([key]) => !heldAt(held, key)).map(([key, doc]) => [key, save(undefined, key, doc, null, now)])

/** An old exercise, carried over as it is under the id it names. One that names none cannot be kept. */
const carryingExercise =
  (entry: unknown, now: number): Step =>
  (held) => {
    const id = fieldsOf(fieldsOf(entry).exercise).id
    return isNonEmptyText(id) ? unlessKnown(held, now, [[{ kind: 'exercise', id }, fieldsOf(entry)]]) : []
  }

/**
 * An old routine. Its Keep running goes into a record of its own (rule E6), and only together with the
 * routine: of a routine the store knows, its Keep running counts too.
 */
const carryingRoutine =
  (entry: unknown, now: number): Step =>
  (held) => {
    const { keepRunning, ...routine } = fieldsOf(entry)
    const { id } = routine
    if (!isNonEmptyText(id) || heldAt(held, { kind: 'routine', id })) return []
    const prefs: Array<[RecordKey, Content]> = typeof keepRunning === 'boolean' ? [[{ kind: 'routine-prefs', id }, { keepRunning }]] : []
    return unlessKnown(held, now, [[{ kind: 'routine', id }, routine], ...prefs])
  }

/** The editor's two old settings, read as the editor read them. They are carried over only if the store has no user settings yet (rule D6). */
const carryingSettings =
  (autofill: string | null, voices: string | null, now: number): Step =>
  (held) =>
    autofill === null && voices === null ? [] : unlessKnown(held, now, [[USER_SETTINGS, { autofill: autofill !== 'false', voices: voices === 'separate' ? 'separate' : 'single' }]])

/**
 * The step that carries over what the old keys hold. An entry whose id the store does not know becomes a
 * record; one whose id it knows is left alone, because the store's copy counts. So doing it twice changes
 * nothing.
 */
const carryingOver = (old: Old, now: number): Step =>
  together(
    ...entriesOf(old[EXERCISES]).map((entry) => carryingExercise(entry, now)),
    ...entriesOf(old[ROUTINES]).map((entry) => carryingRoutine(entry, now)),
    carryingSettings(old[AUTOFILL], old[VOICES], now),
  )

/** The old keys as they are now. A browser that lets nobody read its storage has none. */
function oldKeys(): Old | undefined {
  try {
    const [exercises, routines, autofill, voices] = OLD_KEYS.map((key) => localStorage.getItem(key))
    return { [EXERCISES]: exercises, [ROUTINES]: routines, [AUTOFILL]: autofill, [VOICES]: voices }
  } catch {
    return undefined
  }
}

/** Removes the old keys without carrying them over, as an account's data was removed from the device (rule A14). */
export function dropOldKeys() {
  const old = oldKeys()
  if (old) remove(old)
}

/** Whether an account's data was ever removed from the device, also when the store cannot read that. */
const everRemoved = (store: DeviceStore) => store.removals().times > 0 || countWrittenDown() > 0

/** Removes the old keys that still hold what was read there. */
function remove(old: Old) {
  for (const key of OLD_KEYS) if (localStorage.getItem(key) === old[key]) localStorage.removeItem(key)
}

/**
 * Carries over what is under the old keys, and removes them once it is stored.
 *
 * The store has it before this gives back for the first time, so the first screen shows it (rule D2). The
 * keys are removed only after IndexedDB holds it (rule D7), and a key that was written again in the
 * meantime stays for the next start. A store that runs from memory removes nothing (rule D8), until
 * IndexedDB works again and everything that waited is stored. Were the keys left there then, the next start
 * would bring back what the user has deleted since.
 */
export async function carryOver(store: DeviceStore, now: number) {
  if (everRemoved(store)) return dropOldKeys()
  const old = oldKeys()
  if (!old) return
  store.change(carryingOver(old, now))
  await store.settled()
  if (store.mode() === 'stored') return remove(old)
  const unsubscribe = store.subscribe(() => {
    if (store.mode() !== 'stored') return
    unsubscribe()
    remove(old)
  })
}
