import { describe, expect, it } from 'vitest'
import { type Held, nameOf } from '../../store/held'
import type { DeviceRecord } from '../../store/record'
import { mayMakeExercise } from '../store'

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
  it('E11: it may under an id that nothing holds and no routine item names', () => {
    const held = holding(unsent('exercise', 'own-2', own('own-2')), unsent('routine', 'r1', routineWith('r1', 'own-2', 'shuffle')))
    expect(mayMakeExercise(held, 'own-1')).toBe(true)
    expect(mayMakeExercise(holding(), 'own-1')).toBe(true)
  })

  it('E11: it may not under the id of an exercise whose delete is waiting to be sent', () => {
    expect(mayMakeExercise(holding(deleted('own-1')), 'own-1')).toBe(false)
  })

  it('E11: it may not under an id that a stored routine item names while its exercise is not there', () => {
    const held = holding(unsent('routine', 'r1', routineWith('r1', 'shuffle')), unsent('routine', 'r2', routineWith('r2', 'shuffle', 'own-1')))
    expect(mayMakeExercise(held, 'own-1')).toBe(false)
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
    expect(mayMakeExercise(holding(routine(routineWith('r1', 'own-2'), routineWith('r1', 'own-1'))), 'own-1')).toBe(false)
    expect(mayMakeExercise(holding(routine(null, routineWith('r1', 'own-1'))), 'own-1')).toBe(false)
    // What the routine shows counts as before.
    expect(mayMakeExercise(holding(routine(routineWith('r1', 'own-1'), routineWith('r1', 'own-2'))), 'own-1')).toBe(false)
    expect(mayMakeExercise(holding(routine(routineWith('r1', 'own-2'), routineWith('r1', 'own-3'))), 'own-1')).toBe(true)
  })

  it('E11: what is set aside counts for a routine only, and only when this version of the app can read it', () => {
    const setAside = (kind: DeviceRecord['kind'], doc: object): DeviceRecord => ({ kind, id: 'r1', arrival: 4, state: 'swapped', account: null, swap: { doc, savedAt: 2 } })
    expect(mayMakeExercise(holding(setAside('routine', { items: [{ exerciseId: 'own-1' }] })), 'own-1')).toBe(true)
    expect(mayMakeExercise(holding(setAside('settings', routineWith('r1', 'own-1'))), 'own-1')).toBe(true)
  })

  it('E11: a swapped exercise is not asked about here, also when a routine item names it: its address asks the question of rule W4', () => {
    const held = holding(swapped('own-1'), unsent('routine', 'r1', routineWith('r1', 'own-1')))
    expect(mayMakeExercise(held, 'own-1')).toBe(true)
  })

  it('it may not under the id of an exercise that is there: an own one, one this version of the app cannot read, or one that ships with the app', () => {
    const newer = { exercise: { id: 'own-2', title: 'From a newer version', bars: [] } }
    const held = holding(unsent('exercise', 'own-1', own('own-1')), unsent('exercise', 'own-2', newer))
    expect(mayMakeExercise(held, 'own-1')).toBe(false)
    expect(mayMakeExercise(held, 'own-2')).toBe(false)
    expect(mayMakeExercise(held, 'paradiddle')).toBe(false)
  })

  it('a record of another kind under the same id holds no exercise id', () => {
    expect(mayMakeExercise(holding(unsent('routine', 'own-1', routineWith('own-1'))), 'own-1')).toBe(true)
  })
})
