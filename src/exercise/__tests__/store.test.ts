import { describe, expect, it } from 'vitest'
import { newId } from '../../lib/newId'
import { type Held, nameOf } from '../../store/held'
import type { DeviceRecord } from '../../store/record'
import { MAX_ID_LENGTH } from '../../sync/protocol'
import { listedExercises, mayMakeExercise, ownExercises } from '../store'

const own = (id: string) => ({ exercise: { id, title: id, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } })
const routineWith = (id: string, ...exerciseIds: string[]) => ({ id, name: id, items: exerciseIds.map((exerciseId, i) => ({ id: `${id}-${i}`, exerciseId, tempo: 60 })) })

/** A record as a device without an account holds it. */
const unsent = (kind: DeviceRecord['kind'], id: string, doc: object): DeviceRecord => ({ kind, id, arrival: 0, state: 'unsent', doc, savedAt: 1, base: null })
/** An exercise the account has and this device has deleted: the delete waits to be sent. */
const deleted = (id: string): DeviceRecord => ({ kind: 'exercise', id, arrival: 4, state: 'unsent', doc: null, savedAt: 1, base: 3 })
/** An exercise with this device's version set aside, and no account's version to show. */
const swapped = (id: string): DeviceRecord => ({ kind: 'exercise', id, arrival: 4, state: 'swapped', account: null, swap: { doc: own(id), savedAt: 1 } })
const holding = (...records: DeviceRecord[]): Held => new Map(records.map((record) => [nameOf(record), record]))

describe('whether a new exercise may be made under an id', () => {
  /** The same as `mayMakeExercise`, on a device where every stored record can be read unless named. */
  const mayMake = (held: Held, id: string, ...unreadable: string[]) => mayMakeExercise(held, id, new Set(unreadable))

  it('E11: it may under an id that nothing holds and no routine item names', () => {
    const held = holding(unsent('exercise', 'own-2', own('own-2')), unsent('routine', 'r1', routineWith('r1', 'own-2', 'shuffle')))
    expect(mayMake(held, 'own-1')).toBe(true)
    expect(mayMake(holding(), 'own-1')).toBe(true)
  })

  it('E11: it may not under the id of an exercise whose delete is waiting to be sent', () => {
    expect(mayMake(holding(deleted('own-1')), 'own-1')).toBe(false)
  })

  it('E11: it may not under an id that a stored routine item names while its exercise is not there', () => {
    const held = holding(unsent('routine', 'r1', routineWith('r1', 'shuffle')), unsent('routine', 'r2', routineWith('r2', 'shuffle', 'own-1')))
    expect(mayMake(held, 'own-1')).toBe(false)
  })

  it('E11: it may not under an id that the set-aside version of a swapped routine names: its items come back if the user saves that version', () => {
    const routine = (account: object | null, setAside: object): DeviceRecord => ({
      kind: 'routine',
      id: 'r1',
      arrival: 4,
      state: 'swapped',
      account: account && { version: 3, doc: account, savedAt: 1 },
      swap: { doc: setAside, savedAt: 2 },
    })
    // Only what was set aside names the exercise: the account's version does not, or the account has none.
    expect(mayMake(holding(routine(routineWith('r1', 'own-2'), routineWith('r1', 'own-1'))), 'own-1')).toBe(false)
    expect(mayMake(holding(routine(null, routineWith('r1', 'own-1'))), 'own-1')).toBe(false)
    // What the routine shows counts as before.
    expect(mayMake(holding(routine(routineWith('r1', 'own-1'), routineWith('r1', 'own-2'))), 'own-1')).toBe(false)
    expect(mayMake(holding(routine(routineWith('r1', 'own-2'), routineWith('r1', 'own-3'))), 'own-1')).toBe(true)
  })

  it('E11: what is set aside counts for a routine only, and only when this version of the app can read it', () => {
    const setAside = (kind: DeviceRecord['kind'], doc: object): DeviceRecord => ({ kind, id: 'r1', arrival: 4, state: 'swapped', account: null, swap: { doc, savedAt: 2 } })
    expect(mayMake(holding(setAside('routine', { items: [{ exerciseId: 'own-1' }] })), 'own-1')).toBe(true)
    expect(mayMake(holding(setAside('settings', routineWith('r1', 'own-1'))), 'own-1')).toBe(true)
  })

  it.each([
    ['is longer than the account takes', 'a'.repeat(MAX_ID_LENGTH + 1)],
    ['is no well-formed text', 'own-\ud800'],
    ['is empty', ''],
    ['holds a slash', 'a/b'],
    ['holds a question mark', 'a?b'],
    ['holds a number sign', 'a#b'],
    ['holds a percent sign', 'a%20b'],
    ['holds a space', 'a b'],
  ])('E11: it may not under an id that %s', (_, id) => {
    expect(mayMake(holding(), id)).toBe(false)
  })

  it('E11: it may under the longest id the account takes, and under every id the app makes', () => {
    expect(mayMake(holding(), 'a'.repeat(MAX_ID_LENGTH))).toBe(true)
    expect(mayMake(holding(), newId('own'))).toBe(true)
  })

  it('E11: a swapped exercise that is stored under such an id still asks its question', () => {
    expect(mayMake(holding(swapped('a/b')), 'a/b')).toBe(true)
  })

  it('E11: a swapped exercise is not asked about here, also when a routine item names it: its address asks the question of rule W4', () => {
    const held = holding(swapped('own-1'), unsent('routine', 'r1', routineWith('r1', 'own-1')))
    expect(mayMake(held, 'own-1')).toBe(true)
  })

  it('E11: it may not under the id of a swapped exercise when this version of the app cannot read one of the two versions: its address asks no question', () => {
    const newer = { exercise: { id: 'own-1', title: 'From a newer version', bars: [] } }
    const between = (account: object, setAside: object): DeviceRecord => ({ kind: 'exercise', id: 'own-1', arrival: 4, state: 'swapped', account: { version: 3, doc: account, savedAt: 1 }, swap: { doc: setAside, savedAt: 2 } })
    expect(mayMake(holding(between(newer, own('own-1'))), 'own-1')).toBe(false)
    expect(mayMake(holding(between(own('own-1'), newer)), 'own-1')).toBe(false)
    expect(mayMake(holding(between(own('own-1'), own('own-1'))), 'own-1')).toBe(true)
  })

  it('it may not under the id of an exercise that is there: an own one, one this version of the app cannot read, or one that ships with the app', () => {
    const newer = { exercise: { id: 'own-2', title: 'From a newer version', bars: [] } }
    const held = holding(unsent('exercise', 'own-1', own('own-1')), unsent('exercise', 'own-2', newer))
    expect(mayMake(held, 'own-1')).toBe(false)
    expect(mayMake(held, 'own-2')).toBe(false)
    expect(mayMake(held, 'paradiddle')).toBe(false)
  })

  it('E11: it may not under the id of a stored exercise that is no record this version of the app can read', () => {
    expect(mayMake(holding(), 'own-1', 'exercise/own-1')).toBe(false)
    expect(mayMake(holding(), 'own-2', 'exercise/own-1')).toBe(true)
    expect(mayMake(holding(), 'own-1', 'routine/own-1')).toBe(true)
  })

  it('a record of another kind under the same id holds no exercise id', () => {
    expect(mayMake(holding(unsent('routine', 'own-1', routineWith('own-1'))), 'own-1')).toBe(true)
  })
})

describe("the user's own exercises", () => {
  /** An exercise that both this device and the account have changed: the account's version is shown, this device's is set aside. */
  const swappedBeside = (id: string): DeviceRecord => ({ kind: 'exercise', id, arrival: 4, state: 'swapped', account: { version: 3, doc: own(id), savedAt: 1 }, swap: { doc: { exercise: { ...own(id).exercise, title: 'set aside' } }, savedAt: 2 } })
  const held = holding(unsent('exercise', 'own-3', own('own-3')), swapped('own-2'), swappedBeside('own-1'), deleted('own-4'))

  it("W3: the Exercises list has a swapped one under the account's version and says that it carries the mark, in the order of the ids", () => {
    expect(listedExercises(held).slice(0, 1)).toEqual([{ id: 'own-1', content: own('own-1'), swap: 'beside' }])
    expect(listedExercises(held).map(({ id, swap }) => [id, swap])).toEqual([
      ['own-1', 'beside'],
      ['own-2', 'alone'],
      ['own-3', undefined],
    ])
  })

  it("W2: only the Exercises list has a swapped one with no account's version: it is not among the exercises that are there", () => {
    expect(listedExercises(held)[1]).toEqual({ id: 'own-2', content: own('own-2'), swap: 'alone' })
    expect(ownExercises(held)).toEqual([own('own-1'), own('own-3')])
  })

  it('a record whose content names another id than its own is in neither', () => {
    const misnamed = holding(unsent('exercise', 'own-1', own('own-9')))
    expect(listedExercises(misnamed)).toEqual([])
    expect(ownExercises(misnamed)).toEqual([])
  })
})
