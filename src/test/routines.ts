import { act } from '@testing-library/react'
import type { Exercise } from '../exercise/model'
import { ownExercises, type StoredExercise } from '../exercise/store'
import type { Routine, RoutineItem } from '../routines/model'
import { routinesOf } from '../routines/store'
import { type DeviceStore, deviceStore } from '../store/deviceStore'
import type { Change, Step } from '../store/held'
import type { DeviceRecord, RecordKey } from '../store/record'
import type { Content, Kind } from '../sync/protocol'
import { behindTab, heardFrom, otherTab } from './tabs'

// Routines and the user's own exercises as the tests put them into the device store and read them back.

/** The store the helpers below write to: the app's, or another tab's for as long as `elsewhere` lets it. */
let writing = deviceStore

/** A record as a device without an account holds it. */
const unsent = (key: RecordKey, doc: Content): DeviceRecord => ({ ...key, arrival: 0, state: 'unsent', doc, savedAt: 1, base: null })

/** The step that puts `records` in place of every record of these kinds. */
const inPlaceOf =
  (kinds: Kind[], records: DeviceRecord[]): Step =>
  (held) => [...[...held.values()].filter((record) => kinds.includes(record.kind)).map((record): Change => [record, undefined]), ...records.map((record): Change => [record, record])]

export const routine = (id: string, name: string, ...items: RoutineItem[]): Routine => ({ id, name, items })
/** Puts these routines into the store, in place of what is there. One that says whether it keeps running gets a record of that. */
export const store = (...routines: Routine[]) =>
  writing().change(
    inPlaceOf(
      ['routine', 'routine-prefs'],
      routines.flatMap(({ keepRunning, ...stored }) => [
        unsent({ kind: 'routine', id: stored.id }, stored),
        ...(keepRunning === undefined ? [] : [unsent({ kind: 'routine-prefs', id: stored.id }, { keepRunning })]),
      ]),
    ),
  )
/** The routines as the app's store has them now. */
export const stored = () => routinesOf(deviceStore().records())

/** One of the user's own exercises, as it is stored: no bars, in 4/4. */
export const own = (id: string, title: string, start = 80) => ({
  exercise: { id, title, tempo: { start }, timeSignature: { beats: 4, unit: 4 }, measures: [] } satisfies Exercise,
})
/** Puts these exercises into the store as the user's own, in place of what is there. */
export const storeOwn = (...items: StoredExercise[]) =>
  writing().change(
    inPlaceOf(
      ['exercise'],
      items.map((item) => unsent({ kind: 'exercise', id: item.exercise.id }, item)),
    ),
  )
/** The user's own exercises as the app's store has them now. */
export const storedOwn = () => ownExercises(deviceStore().records())

/** Everything the app has stored: in localStorage and in the device store. A test that says something stores nothing compares this before and after. */
export const everythingStored = () => ({ local: { ...localStorage }, records: [...deviceStore().records().values()] })

/** Lets the helpers above write to `tab` for as long as `change` takes. */
const writingTo = (tab: DeviceStore, change: () => void) => {
  writing = () => tab
  try {
    change()
  } finally {
    writing = deviceStore
  }
}

/**
 * What another tab does once this tab has stored its changes: it changes what is stored, with the helpers
 * above, and this tab hears of it. Resolves once the app has read the change and drawn it.
 */
export const elsewhere = async (change: () => void) => {
  await whenStored()
  const tab = await otherTab()
  writingTo(tab, change)
  await heardFrom(tab)
}

/**
 * What another tab does while this tab, which has stored its changes, is asleep: it changes what is stored,
 * with the helpers above, and this tab does not hear of it. So this tab is behind, until it reads the store
 * again or writes to it.
 */
export const unheard = async (change: () => void) => {
  await whenStored()
  await behindTab((tab) => writingTo(tab, change))
}

/** Resolves once the app has stored every change made so far, and has drawn what IndexedDB holds then. */
export const whenStored = () => act(() => deviceStore().settled())

/** Warm-up with two built-in exercises. */
export const warmUpOfTwo = () => routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }, { id: 'i2', exerciseId: 'rock-8ths', tempo: 80 })
/** Warm-up with three items: the paradiddle twice, at its own tempo each time, around a built-in exercise in 6/8. */
export const warmUpOfThree = () =>
  routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }, { id: 'i2', exerciseId: 'six-eight', tempo: 72 }, { id: 'i3', exerciseId: 'paradiddle', tempo: 104 })

