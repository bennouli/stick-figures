import { describe, expect, it } from 'vitest'
import { applied, type Change, contentAt, contentsOf, discarding, hasUnreadableSwap, type Held, heldAt, listedOf, nameOf, removing, saving, setting, type Step, swapAt, together } from '../held'
import type { DeviceRecord } from '../record'

const NOW = 5000
const own = (id: string, title = id) => ({ exercise: { id, title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } })
/** A record as a device without an account holds it. */
const unsent = (kind: DeviceRecord['kind'], id: string, doc: unknown): DeviceRecord => ({ kind, id, arrival: 0, state: 'unsent', doc: doc as object, savedAt: 1000, base: null })
const synced = (kind: DeviceRecord['kind'], id: string, doc: object, arrival: number): DeviceRecord => ({ kind, id, arrival, state: 'synced', doc, savedAt: 1000, base: 3 })
const holding = (...records: DeviceRecord[]): Held => new Map(records.map((record) => [nameOf(record), record]))
/** Nothing is stored that this version of the app cannot read. */
const ALL_READ: ReadonlySet<string> = new Set()
const after = (held: Held, step: Step) => applied(held, step(held, ALL_READ))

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

  it.each<[string, DeviceRecord]>([
    ['an unsent record', unsent('exercise', 'a', own('a'))],
    ['a synced record', synced('exercise', 'a', own('a'), 4)],
    ['a synced record that has changed since it was opened', synced('exercise', 'a', own('a', 'Changed'), 9)],
    ['a swapped record', { ...key, arrival: 4, state: 'swapped', account: { version: 3, doc: own('a', 'Theirs'), savedAt: 1000 }, swap: { doc: own('a', 'Mine'), savedAt: 2000 } }],
    ['a swap that is left after the account deleted the record', { ...key, arrival: 9, state: 'swapped', account: { version: 3, doc: null, savedAt: 1000 }, swap: { doc: own('a', 'Mine'), savedAt: 2000 } }],
    // The account's version went without an arrival: the editor remembers the record as it is (rule Y10).
    ['a swap that is left after the account has no trace of the record any more', { ...key, arrival: 4, state: 'swapped', account: null, swap: { doc: own('a', 'Mine'), savedAt: 2000 } }],
  ])('Y17: a save without unsaved changes stores nothing for a record that is there: %s stays as it is', (_, record) => {
    const held = holding(record)
    expect(saving(key, own('a', 'Shown in the editor'), { arrival: 4 }, NOW, false)(held, ALL_READ)).toEqual([])
    expect(after(held, saving(key, own('a', 'Shown in the editor'), { arrival: 4 }, NOW, false))).toBe(held)
  })

  it.each<[string, DeviceRecord[]]>([
    ['there is no record', []],
    ['its delete waits to be sent', [{ ...key, arrival: 4, state: 'unsent', doc: null, savedAt: 1000, base: 3 }]],
  ])('Y17: a save without unsaved changes stores like any other when the record is not there: %s', (_, records) => {
    const held = holding(...records)
    const [unchanged, changed] = [saving(key, own('a'), { arrival: 4 }, NOW, false), saving(key, own('a'), { arrival: 4 }, NOW)]
    expect(unchanged(held, ALL_READ)).toEqual(changed(held, ALL_READ))
    expect(heldAt(after(held, unchanged), key)).toMatchObject({ state: 'unsent', doc: own('a'), savedAt: NOW })
  })

  it('Y17: a save says that it has unsaved changes unless it is told otherwise', () => {
    const held = holding(synced('exercise', 'a', own('a'), 4))
    expect(saving(key, own('a', 'Mine'), { arrival: 4 }, NOW)(held, ALL_READ)).toEqual(saving(key, own('a', 'Mine'), { arrival: 4 }, NOW, true)(held, ALL_READ))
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

  it("W8: discarding ends the swap of a record, which then shows the account's version as a synced record", () => {
    const swapped: DeviceRecord = { ...key, arrival: 4, state: 'swapped', account: { version: 3, doc: own('a', 'Theirs'), savedAt: 1000 }, swap: { doc: own('a', 'Mine'), savedAt: 2000 } }
    expect([...after(holding(swapped, unsent('exercise', 'b', own('b'))), discarding(key)).values()]).toEqual([synced('exercise', 'a', own('a', 'Theirs'), 4), unsent('exercise', 'b', own('b'))])
  })

  it("W9: discarding a swap with no account's version removes the record", () => {
    const swapped: DeviceRecord = { ...key, arrival: 4, state: 'swapped', account: null, swap: { doc: own('a', 'Mine'), savedAt: 2000 } }
    expect(after(holding(swapped), discarding(key)).size).toBe(0)
  })

  it('made of several is made one after the other: each sees what the ones before it left', () => {
    const save = saving(key, own('a'), null, NOW)
    const both = together(removing(key, NOW), save, removing({ kind: 'exercise', id: 'b' }, NOW))
    const held = holding(synced('exercise', 'a', own('a'), 4), unsent('exercise', 'b', own('b')))
    // The save comes after the delete, so it is a save onto a delete that waits: an unsent change from the same version.
    expect([...after(held, both).values()]).toEqual([{ ...key, arrival: 4, state: 'unsent', doc: own('a'), savedAt: NOW, base: 3 }])
  })
})

describe('a step that is made of several, for a change that had to wait', () => {
  it('Y12: tells each of them what the tab showed then: what another tab has changed since stays, and the rest is done', () => {
    const [a, b] = [unsent('exercise', 'a', own('a')), unsent('exercise', 'b', own('b'))]
    const newer = unsent('exercise', 'a', own('a', 'Newer'))
    const held = holding(newer, b)
    expect([...applied(held, together(removing(a, NOW), removing(b, NOW))(held, ALL_READ, holding(a, b))).values()]).toEqual([newer])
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

  const swapped: DeviceRecord = { kind: 'exercise', id: 'a', arrival: 4, state: 'swapped', account: { version: 3, doc: own('a', 'Account'), savedAt: 1 }, swap: { doc: own('a', 'Swap'), savedAt: 2 } }
  const deletedInAccount: DeviceRecord = { ...swapped, account: { version: 3, doc: null, savedAt: 1 } }
  const noTrace: DeviceRecord = { ...swapped, account: null }

  it("W1: is the account's version of a swapped record, never the swap", () => {
    expect(contentAt(holding(swapped), 'exercise', 'a')).toEqual(own('a', 'Account'))
    expect(contentsOf(holding(swapped), 'exercise')).toEqual([{ id: 'a', content: own('a', 'Account') }])
  })

  it("W2: is nothing for a swapped record with no account's version, which only its own catalog lists, under the swap", () => {
    const held = holding(deletedInAccount, unsent('exercise', 'b', own('b')))
    expect(contentsOf(held, 'exercise')).toEqual([{ id: 'b', content: own('b') }])
    expect(contentAt(held, 'exercise', 'a')).toBeUndefined()
    expect(listedOf(held, 'exercise')).toEqual([
      { id: 'a', content: own('a', 'Swap'), swap: 'alone' },
      { id: 'b', content: own('b') },
    ])
    expect(listedOf(holding(noTrace), 'exercise')).toEqual([{ id: 'a', content: own('a', 'Swap'), swap: 'alone' }])
  })

  it("W3: a catalog lists a swapped record under the account's version, and says that it has a swap beside it", () => {
    expect(listedOf(holding(unsent('exercise', 'b', own('b')), swapped), 'exercise')).toEqual([
      { id: 'a', content: own('a', 'Account'), swap: 'beside' },
      { id: 'b', content: own('b') },
    ])
    expect(listedOf(holding(swapped), 'routine')).toEqual([])
  })

  it('D10: a catalog leaves out a record whose content does not pass the parser of its kind, also when that content is a swap', () => {
    const unreadable: DeviceRecord = { ...noTrace, swap: { doc: { exercise: { id: 'a', title: 'From a newer version', bars: [] } }, savedAt: 2 } }
    expect(listedOf(holding(unreadable, unsent('exercise', 'b', { exercise: {} })), 'exercise')).toEqual([])
  })
})

describe('what the swap question asks about', () => {
  const swapped: DeviceRecord = { kind: 'exercise', id: 'a', arrival: 4, state: 'swapped', account: { version: 3, doc: own('a', 'Account'), savedAt: 1111 }, swap: { doc: own('a', 'Swap'), savedAt: 2222 } }

  it("W4: is this device's version and the account's, each with the time it was saved", () => {
    expect(swapAt(holding(swapped), 'exercise', 'a')).toEqual({ device: { content: own('a', 'Swap'), savedAt: 2222 }, account: { content: own('a', 'Account'), savedAt: 1111 } })
  })

  it("W9: is this device's version alone when the account deleted the record, with the time of that when it is known", () => {
    const deletedInAccount: DeviceRecord = { ...swapped, account: { version: 3, doc: null, savedAt: 1111 } }
    expect(swapAt(holding(deletedInAccount), 'exercise', 'a')).toEqual({ device: { content: own('a', 'Swap'), savedAt: 2222 }, account: null, deletedAt: 1111 })
    expect(swapAt(holding({ ...swapped, account: null }), 'exercise', 'a')).toEqual({ device: { content: own('a', 'Swap'), savedAt: 2222 }, account: null, deletedAt: null })
  })

  it('W4: is nothing for a record that is not swapped, or that is not there', () => {
    expect(swapAt(holding(unsent('exercise', 'a', own('a'))), 'exercise', 'a')).toBeUndefined()
    expect(swapAt(holding(synced('exercise', 'a', own('a'), 4)), 'exercise', 'a')).toBeUndefined()
    expect(swapAt(holding(swapped), 'exercise', 'b')).toBeUndefined()
    expect(swapAt(holding(swapped), 'routine', 'a')).toBeUndefined()
  })

  it('D10: is nothing when this version of the app cannot read one of the two versions', () => {
    const fromNewer = { exercise: { id: 'a', title: 'From a newer version', bars: [] } }
    expect(swapAt(holding({ ...swapped, swap: { doc: fromNewer, savedAt: 2222 } }), 'exercise', 'a')).toBeUndefined()
    expect(swapAt(holding({ ...swapped, account: { version: 3, doc: fromNewer, savedAt: 1111 } }), 'exercise', 'a')).toBeUndefined()
  })

  it('D10: is known to be there and unreadable only for a swapped record, not for one that has no swap or is not there', () => {
    const unreadable: DeviceRecord = { ...swapped, swap: { doc: { exercise: {} }, savedAt: 2222 } }
    expect(hasUnreadableSwap(holding(unreadable), unreadable)).toBe(true)
    expect(hasUnreadableSwap(holding(swapped), swapped)).toBe(false)
    expect(hasUnreadableSwap(holding(synced('exercise', 'a', own('a'), 4)), swapped)).toBe(false)
    expect(hasUnreadableSwap(holding(), swapped)).toBe(false)
  })
})
