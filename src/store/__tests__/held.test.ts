import { describe, expect, it } from 'vitest'
import { applied, type Change, contentAt, contentsOf, type Held, heldAt, nameOf, removing, saving, setting, type Step, together } from '../held'
import type { DeviceRecord } from '../record'

const NOW = 5000
const own = (id: string, title = id) => ({ exercise: { id, title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } })
/** A record as a device without an account holds it. */
const unsent = (kind: DeviceRecord['kind'], id: string, doc: unknown): DeviceRecord => ({ kind, id, arrival: 0, state: 'unsent', doc: doc as object, savedAt: 1000, base: null })
const synced = (kind: DeviceRecord['kind'], id: string, doc: object, arrival: number): DeviceRecord => ({ kind, id, arrival, state: 'synced', doc, savedAt: 1000, base: 3 })
const holding = (...records: DeviceRecord[]): Held => new Map(records.map((record) => [nameOf(record), record]))
const after = (held: Held, step: Step) => applied(held, step(held))

describe('the records a device holds', () => {
  it('are held one per kind and id: the same id under two kinds is two records', () => {
    const held = holding(unsent('routine', 'r1', { id: 'r1', name: 'Warm-up', items: [] }), unsent('routine-prefs', 'r1', { keepRunning: false }))
    expect(heldAt(held, { kind: 'routine', id: 'r1' })?.kind).toBe('routine')
    expect(heldAt(held, { kind: 'routine-prefs', id: 'r1' })?.kind).toBe('routine-prefs')
    expect(heldAt(held, { kind: 'exercise', id: 'r1' })).toBeUndefined()
  })

  it('are the same records after changes that change nothing', () => {
    const record = unsent('exercise', 'a', own('a'))
    const held = holding(record)
    expect(applied(held, [])).toBe(held)
    expect(applied(held, [[record, record]])).toBe(held)
    expect(applied(held, [[{ kind: 'exercise', id: 'b' }, undefined]])).toBe(held)
  })

  it('are new records after a change, and the ones before are as they were', () => {
    const a = unsent('exercise', 'a', own('a'))
    const b = unsent('exercise', 'b', own('b'))
    const held = holding(a)
    const changes: Change[] = [
      [b, b],
      [a, undefined],
    ]
    expect([...applied(held, changes).values()]).toEqual([b])
    expect([...held.values()]).toEqual([a])
  })
})

describe('a step', () => {
  const key = { kind: 'exercise', id: 'a' } as const

  it('Y12: saving makes a record that is not there, as one the account never had', () => {
    expect(heldAt(after(holding(), saving(key, own('a'), null, NOW)), key)).toEqual({ ...key, arrival: 0, state: 'unsent', doc: own('a'), savedAt: NOW, base: null })
  })

  it('Y12: saving carries what the editor opened, so a synced record that changed since becomes swapped', () => {
    const held = holding(synced('exercise', 'a', own('a'), 4))
    expect(heldAt(after(held, saving(key, own('a', 'Mine'), { arrival: 3 }, NOW)), key)?.state).toBe('swapped')
    expect(heldAt(after(held, saving(key, own('a', 'Mine'), { arrival: 4 }, NOW)), key)?.state).toBe('unsent')
  })

  it('setting saves over whatever the record holds: the last save counts, and nothing is swapped', () => {
    const settings = { kind: 'settings', id: 'user' } as const
    const held = holding(synced('settings', 'user', { autofill: true, voices: 'single' }, 4))
    expect(heldAt(after(held, setting(settings, { autofill: false, voices: 'single' }, NOW)), settings)).toEqual({
      ...settings,
      arrival: 4,
      state: 'unsent',
      doc: { autofill: false, voices: 'single' },
      savedAt: NOW,
      base: 3,
    })
    expect(heldAt(after(holding(), setting(settings, { autofill: false, voices: 'single' }, NOW)), settings)).toMatchObject({ state: 'unsent', base: null })
  })

  it('removing takes away a record the account never had, and leaves a delete to send for one it has', () => {
    expect(after(holding(unsent('exercise', 'a', own('a'))), removing(key, NOW)).size).toBe(0)
    expect(heldAt(after(holding(synced('exercise', 'a', own('a'), 4)), removing(key, NOW)), key)).toMatchObject({ state: 'unsent', doc: null, base: 3, savedAt: NOW })
  })

  it('made of several is made one after the other: each sees what the ones before it left', () => {
    const save = saving(key, own('a'), null, NOW)
    const both = together(removing(key, NOW), save, removing({ kind: 'exercise', id: 'b' }, NOW))
    const held = holding(synced('exercise', 'a', own('a'), 4), unsent('exercise', 'b', own('b')))
    // The save comes after the delete, so it is a save onto a delete that waits: an unsent change from the same version.
    expect([...after(held, both).values()]).toEqual([{ ...key, arrival: 4, state: 'unsent', doc: own('a'), savedAt: NOW, base: 3 }])
  })
})

describe('what the records show', () => {
  const held = holding(
    unsent('exercise', 'b', own('b')),
    unsent('exercise', 'a', own('a')),
    unsent('exercise', 'c', own('c')),
    unsent('routine', 'a', { id: 'a', name: 'Warm-up', items: [] }),
  )

  it('is listed by kind, in the order of the ids whatever order the records came in', () => {
    expect(contentsOf(held, 'exercise')).toEqual([
      { id: 'a', content: own('a') },
      { id: 'b', content: own('b') },
      { id: 'c', content: own('c') },
    ])
    expect(contentsOf(held, 'routine')).toEqual([{ id: 'a', content: { id: 'a', name: 'Warm-up', items: [] } }])
    expect(contentsOf(held, 'settings')).toEqual([])
  })

  it('is found by kind and id', () => {
    expect(contentAt(held, 'exercise', 'b')).toEqual(own('b'))
    expect(contentAt(held, 'routine', 'b')).toBeUndefined()
  })

  it('D10: leaves out a record whose content does not pass the parser of its kind', () => {
    const unreadable = holding(unsent('exercise', 'a', own('a')), unsent('exercise', 'b', { exercise: { id: 'b', title: 'From a newer version', bars: [] } }))
    expect(contentsOf(unreadable, 'exercise')).toEqual([{ id: 'a', content: own('a') }])
    expect(contentAt(unreadable, 'exercise', 'b')).toBeUndefined()
  })

  it('leaves out a record that shows nothing: its delete waits to be sent', () => {
    const waiting: DeviceRecord = { kind: 'exercise', id: 'a', arrival: 4, state: 'unsent', doc: null, savedAt: 1000, base: 3 }
    expect(contentsOf(holding(waiting), 'exercise')).toEqual([])
  })

  it("W1: is the account's version of a swapped record, never the swap", () => {
    const swapped: DeviceRecord = { kind: 'exercise', id: 'a', arrival: 4, state: 'swapped', account: { version: 3, doc: own('a', 'Account'), savedAt: 1 }, swap: { doc: own('a', 'Swap'), savedAt: 2 } }
    expect(contentAt(holding(swapped), 'exercise', 'a')).toEqual(own('a', 'Account'))
  })
})
