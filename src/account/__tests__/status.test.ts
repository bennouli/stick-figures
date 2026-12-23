import { describe, expect, it } from 'vitest'
import type { Held } from '../../store/held'
import { nameOf } from '../../store/held'
import type { DeviceRecord, RecordKey } from '../../store/record'
import type { Content, Mutation, RejectReason } from '../../sync/protocol'
import { own, routine } from '../../test/routines'
import { addedTo, nameAt, neverSent, statusOf, swapsDiscarded } from '../status'

// What the account page counts of what a device holds (rules Y14, A13 and A11), on records as a sync run
// leaves them.

const exercise = (id: string): RecordKey => ({ kind: 'exercise', id })
const aRoutine = (id: string): RecordKey => ({ kind: 'routine', id })
const titled = (key: RecordKey, title: string): Content => (key.kind === 'routine' ? routine(key.id, title) : own(key.id, title))

const synced = (key: RecordKey, title = key.id): DeviceRecord => ({ ...key, arrival: 1, state: 'synced', doc: titled(key, title), savedAt: 1, base: 3 })
const unsent = (key: RecordKey, title = key.id, base: number | null = null, more: { rejected?: RejectReason; sent?: Mutation } = {}): DeviceRecord => ({ ...key, arrival: 0, state: 'unsent', doc: titled(key, title), savedAt: 1, base, ...more })
/** An unsent record that the server refused for this reason. */
const refused = (key: RecordKey, title: string, rejected: RejectReason) => unsent(key, title, null, { rejected })
const deleted = (key: RecordKey): DeviceRecord => ({ ...key, arrival: 1, state: 'unsent', doc: null, savedAt: 1, base: 3 })
const swapped = (key: RecordKey, title = key.id): DeviceRecord => ({ ...key, arrival: 2, state: 'swapped', account: { version: 4, doc: titled(key, title), savedAt: 1 }, swap: { doc: titled(key, `${title}, mine`), savedAt: 2 } })
const holding = (...records: DeviceRecord[]): Held => new Map(records.map((record) => [nameOf(record), record]))

describe('the sync status of what a device holds', () => {
  it('Y14: a device whose every record is synced has nothing unsent, no swaps and nothing rejected', () => {
    expect(statusOf(holding(synced(exercise('a')), synced(aRoutine('r'))))).toEqual({ unsent: 0, swaps: 0, rejected: [] })
    expect(statusOf(holding())).toEqual({ unsent: 0, swaps: 0, rejected: [] })
  })

  it('Y14: counts the unsent exercises and routines, a delete that waits to be sent among them', () => {
    const held = holding(synced(exercise('a')), unsent(exercise('b')), unsent(aRoutine('r'), 'Warm-up', 2), deleted(exercise('c')))
    expect(statusOf(held)).toMatchObject({ unsent: 3, swaps: 0 })
  })

  it('Y14: counts the swaps apart from the unsent changes', () => {
    const held = holding(swapped(exercise('a')), swapped(aRoutine('r')), unsent(exercise('b')))
    expect(statusOf(held)).toMatchObject({ unsent: 1, swaps: 2 })
  })

  it('Y14: the settings and Keep running are not counted, whatever state they are in', () => {
    const settings: DeviceRecord = { kind: 'settings', id: 'editor', arrival: 0, state: 'unsent', doc: { autofill: true, voices: 'one' }, savedAt: 1, base: null, rejected: 'invalid' }
    const prefs: DeviceRecord = { kind: 'routine-prefs', id: 'r', arrival: 2, state: 'swapped', account: null, swap: { doc: { keepRunning: true }, savedAt: 1 } }
    expect(statusOf(holding(settings, prefs))).toEqual({ unsent: 0, swaps: 0, rejected: [] })
  })

  it('Y8: names every rejected exercise and routine with its reason, and counts it as unsent', () => {
    const held = holding(
      refused(aRoutine('r'), 'Warm-up', 'account-full'),
      refused(exercise('b'), 'Flam', 'invalid'),
      refused(exercise('a'), 'Paradiddle', 'too-large'),
      unsent(exercise('c'), 'Fine'),
    )
    expect(statusOf(held)).toEqual({
      unsent: 4,
      swaps: 0,
      rejected: [
        { name: 'Paradiddle', reason: 'too-large' },
        { name: 'Flam', reason: 'invalid' },
        { name: 'Warm-up', reason: 'account-full' },
      ],
    })
  })

  it('A13: what would be lost with the account’s data is the unsent changes and the swaps together', () => {
    expect(neverSent(statusOf(holding(unsent(exercise('a')), deleted(exercise('b')), swapped(aRoutine('r')), synced(exercise('c')))))).toBe(3)
    expect(neverSent(statusOf(holding(synced(exercise('c')))))).toBe(0)
  })
})

describe('the name of an exercise or a routine', () => {
  it('Y8: is the exercise’s title or the routine’s name, as the device shows it', () => {
    const held = holding(unsent(exercise('a'), 'Paradiddle'), synced(aRoutine('r'), 'Warm-up'), swapped(exercise('s'), 'Shuffle'))
    expect([nameAt(held, exercise('a')), nameAt(held, aRoutine('r')), nameAt(held, exercise('s'))]).toEqual(['Paradiddle', 'Warm-up', 'Shuffle'])
  })

  it('Y8: one without a name, or that shows nothing, is called Untitled', () => {
    const held = holding(unsent(exercise('a'), '  '), unsent(aRoutine('r'), ''), deleted(exercise('gone')))
    expect([nameAt(held, exercise('a')), nameAt(held, aRoutine('r')), nameAt(held, exercise('gone')), nameAt(held, exercise('never')), nameAt(held, aRoutine('never'))]).toEqual(Array(5).fill('Untitled'))
  })
})

describe('what the first sync run after signing in added to the account', () => {
  const made = [exercise('a'), exercise('b'), aRoutine('r'), exercise('c'), aRoutine('q')]
  const onItsWay: Mutation = { mutationId: 'm1', kind: 'exercise', id: 'c', base: null, doc: own('c', 'c'), savedAt: 1 }

  it('A11: counts the exercises and routines made without an account whose create the account has taken: synced now, or saved again since from the account’s version', () => {
    const held = holding(synced(exercise('a')), unsent(exercise('b'), 'b, again', 5), synced(aRoutine('r')))
    expect(addedTo(held, made)).toEqual({ exercises: 2, routines: 1 })
  })

  it('A11: does not count one that is still unsent as made, on its way, swapped or gone, nor a record that was not made on the device', () => {
    const held = holding(unsent(exercise('a')), unsent(exercise('c'), 'c', null, { sent: onItsWay }), swapped(aRoutine('r')), synced(exercise('other')))
    expect(addedTo(held, made)).toEqual({ exercises: 0, routines: 0 })
  })
})

describe('what is discarded when the account is deleted', () => {
  it('A15: every swap that stands beside the account’s version, of an exercise or a routine; one that is all there is of its record stays', () => {
    const alone: DeviceRecord = { ...exercise('c'), arrival: 2, state: 'swapped', account: null, swap: { doc: titled(exercise('c'), 'Mine'), savedAt: 2 } }
    const deletedThere: DeviceRecord = { ...alone, id: 'd', account: { version: 4, doc: null, savedAt: 1 } }
    expect(swapsDiscarded(holding(swapped(exercise('a')), swapped(aRoutine('r')), alone, deletedThere, unsent(exercise('b')), synced(exercise('e'))))).toBe(2)
    expect(swapsDiscarded(holding(alone, unsent(exercise('b'))))).toBe(0)
  })
})
