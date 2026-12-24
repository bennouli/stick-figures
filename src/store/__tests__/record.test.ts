import { describe, expect, it } from 'vitest'
import type { AccountVersion, Content, Mutation } from '@/sync/protocol'
import { type DeviceRecord, discard, forget, ofNoAccount, type Opened, parseDeviceRecord, remove, save, seen, showing, shown, swapOfItsOwn } from '../record'

// The records of one exercise, `ex`, in every state a device can hold it in. Their numbers are all
// different, so a test that expects one of them cannot pass with another.
const KEY = { kind: 'exercise', id: 'ex' } as const
const NOW = 9000
const ARRIVAL = 4

const synced: DeviceRecord = { ...KEY, arrival: ARRIVAL, state: 'synced', doc: { title: 'account' }, savedAt: 1000, base: 7 }
const unsent: DeviceRecord = { ...KEY, arrival: ARRIVAL, state: 'unsent', doc: { title: 'device' }, savedAt: 2000, base: 7 }
const neverSent: DeviceRecord = { ...unsent, base: null }
const onItsWay: Mutation = { mutationId: 'm1', ...KEY, base: 7, doc: { title: 'sent' }, savedAt: 1500 }
const account: AccountVersion = { version: 8, doc: { title: 'account' }, savedAt: 3000 }
const swapped: DeviceRecord = { ...KEY, arrival: ARRIVAL, state: 'swapped', account, swap: { doc: { title: 'swap' }, savedAt: 2500 } }
const deletedInAccount: DeviceRecord = { ...swapped, account: { version: 8, doc: null, savedAt: 3000 } }
const noTrace: DeviceRecord = { ...swapped, account: null }

const CURRENT: Opened = { arrival: ARRIVAL }
const STALE: Opened = { arrival: ARRIVAL - 1 }
const NEW = { title: 'saved' }

describe('saving', () => {
  it('Y12: a save for a record that is not there makes it anew, as one the account never had', () => {
    const made: DeviceRecord = { ...KEY, arrival: 0, state: 'unsent', doc: NEW, savedAt: NOW, base: null }
    expect(save(undefined, KEY, NEW, CURRENT, NOW)).toEqual(made)
    expect(save(undefined, KEY, NEW, null, NOW)).toEqual(made)
  })

  it('Y12: a save from the version that was opened makes a synced record an unsent change made from that version', () => {
    expect(save(synced, KEY, NEW, CURRENT, NOW)).toEqual({ ...KEY, arrival: ARRIVAL, state: 'unsent', doc: NEW, savedAt: NOW, base: 7 })
  })

  it.each<[string, Opened]>([
    ['another arrival was opened', STALE],
    ['no record was opened', null],
  ])('Y12: a synced record that has changed since becomes swapped, with the saved content as the swap: %s', (_, opened) => {
    expect(save(synced, KEY, NEW, opened, NOW)).toEqual({
      ...KEY,
      arrival: ARRIVAL,
      state: 'swapped',
      account: { version: 7, doc: { title: 'account' }, savedAt: 1000 },
      swap: { doc: NEW, savedAt: NOW },
    })
  })

  it("Y12: a save onto a synced record that has changed since is a swap also when its content is what the account has", () => {
    const same = save(synced, KEY, { title: 'account' }, STALE, NOW)
    expect(same.state).toBe('swapped')
  })

  it.each<[string, Opened]>([
    ['the version that was opened', CURRENT],
    ['another arrival', STALE],
    ['no record', null],
  ])('Y12: an unsent record takes the save like any other, whatever was opened: %s', (_, opened) => {
    expect(save(unsent, KEY, NEW, opened, NOW)).toEqual({ ...unsent, doc: NEW, savedAt: NOW })
    expect(save(neverSent, KEY, NEW, opened, NOW)).toEqual({ ...neverSent, doc: NEW, savedAt: NOW })
  })

  it('Y4: a save while a mutation is on its way keeps that mutation as it is', () => {
    expect(save({ ...unsent, sent: onItsWay }, KEY, NEW, CURRENT, NOW)).toEqual({ ...unsent, doc: NEW, savedAt: NOW, sent: onItsWay })
  })

  it('Y8: saving a record again takes the refusal off it, so that it is sent again', () => {
    expect(save({ ...unsent, rejected: 'too-large' }, KEY, NEW, CURRENT, NOW)).toEqual({ ...unsent, doc: NEW, savedAt: NOW })
    expect(save({ ...unsent, sent: onItsWay, rejected: 'invalid' }, KEY, NEW, CURRENT, NOW)).toEqual({ ...unsent, doc: NEW, savedAt: NOW, sent: onItsWay })
  })

  it('Y12: a save onto a delete that waits to be sent takes its place, made from the same version', () => {
    const waiting: DeviceRecord = { ...unsent, doc: null, sent: onItsWay }
    expect(save(waiting, KEY, NEW, STALE, NOW)).toEqual({ ...unsent, doc: NEW, savedAt: NOW, sent: onItsWay })
  })

  it.each<[string, Opened]>([
    ['another arrival was opened', STALE],
    ['no record was opened', null],
  ])('Y12: a swapped record that has changed since takes the saved content as its swap: %s', (_, opened) => {
    expect(save(swapped, KEY, NEW, opened, NOW)).toEqual({ ...swapped, swap: { doc: NEW, savedAt: NOW } })
    expect(save(noTrace, KEY, NEW, opened, NOW)).toEqual({ ...noTrace, swap: { doc: NEW, savedAt: NOW } })
  })

  it("W7: saving from the question ends the swap: an unsent change made from the account's version that was shown", () => {
    expect(save(swapped, KEY, NEW, CURRENT, NOW)).toEqual({ ...KEY, arrival: ARRIVAL, state: 'unsent', doc: NEW, savedAt: NOW, base: 8 })
  })

  it.each<[string, DeviceRecord]>([
    ["the account's version is a deleted one", deletedInAccount],
    ['the account has no trace of the record', noTrace],
  ])('W7: saving from the question makes a new record when %s', (_, record) => {
    expect(save(record, KEY, NEW, CURRENT, NOW)).toEqual({ ...KEY, arrival: ARRIVAL, state: 'unsent', doc: NEW, savedAt: NOW, base: null })
  })
})

describe('deleting', () => {
  it('a record that is not there stays not there', () => {
    expect(remove(undefined, NOW)).toBeUndefined()
  })

  it("a synced record becomes a delete that waits to be sent, made from the account's version", () => {
    expect(remove(synced, NOW)).toEqual({ ...KEY, arrival: ARRIVAL, state: 'unsent', doc: null, savedAt: NOW, base: 7 })
  })

  it('an unsent record the account never had, with nothing on its way, is simply removed', () => {
    expect(remove(neverSent, NOW)).toBeUndefined()
    expect(remove({ ...neverSent, rejected: 'account-full' }, NOW)).toBeUndefined()
    expect(remove({ ...neverSent, doc: null }, NOW)).toBeUndefined()
  })

  it('an unsent change to a record the account has becomes a delete made from the same version', () => {
    expect(remove(unsent, NOW)).toEqual({ ...unsent, doc: null, savedAt: NOW })
    expect(remove({ ...unsent, rejected: 'too-large' }, NOW)).toEqual({ ...unsent, doc: null, savedAt: NOW })
  })

  it('a record whose first mutation is still on its way waits as a delete, and keeps that mutation', () => {
    const creating: Mutation = { ...onItsWay, base: null }
    expect(remove({ ...neverSent, sent: creating }, NOW)).toEqual({ ...neverSent, doc: null, savedAt: NOW, sent: creating })
    expect(remove({ ...unsent, sent: onItsWay }, NOW)).toEqual({ ...unsent, doc: null, savedAt: NOW, sent: onItsWay })
  })

  it('a delete that waits to be sent stays as it is when the record is deleted again', () => {
    const waiting: DeviceRecord = { ...unsent, doc: null, sent: onItsWay }
    expect(remove(waiting, NOW)).toBe(waiting)
  })

  it("W15: deleting a swapped record deletes its swap with it, as a delete made from the account's version", () => {
    expect(remove(swapped, NOW)).toEqual({ ...KEY, arrival: ARRIVAL, state: 'unsent', doc: null, savedAt: NOW, base: 8 })
  })

  it.each<[string, DeviceRecord]>([
    ["the account's version is a deleted one", deletedInAccount],
    ['the account has no trace of the record', noTrace],
  ])("W15: deleting a swapped record with no account's version removes the record: %s", (_, record) => {
    expect(remove(record, NOW)).toBeUndefined()
  })
})

describe('discarding a swap', () => {
  it("W8: ends the swap: the record is synced at the account's version, under the arrival it had", () => {
    expect(discard(swapped)).toEqual({ ...KEY, arrival: ARRIVAL, state: 'synced', doc: { title: 'account' }, savedAt: 3000, base: 8 })
  })

  it.each<[string, DeviceRecord]>([
    ["the account's version is a deleted one", deletedInAccount],
    ['the account has no trace of the record', noTrace],
  ])("W9: removes the record when the swap has no account's version: %s", (_, record) => {
    expect(discard(record)).toBeUndefined()
  })

  it('W8: leaves a record that has no swap as it is: there is nothing to discard', () => {
    expect(discard(synced)).toBe(synced)
    expect(discard(unsent)).toBe(unsent)
    expect(discard(undefined)).toBeUndefined()
  })
})

describe('forgetting the account a record belongs to', () => {
  const sent: Mutation = { ...onItsWay, base: null }
  /** The record as one that no account ever had, with a content and the time it was saved. The arrival stays, so that an editor which is open on it goes on. */
  const ofNobody = (doc: Content, savedAt: number): DeviceRecord => ({ ...KEY, arrival: ARRIVAL, state: 'unsent', doc, savedAt, base: null })

  it.each<[string, DeviceRecord, DeviceRecord | undefined]>([
    ['a synced record keeps its content', synced, ofNobody({ title: 'account' }, 1000)],
    ['an unsent change to a record the account has keeps its content', unsent, ofNobody({ title: 'device' }, 2000)],
    ['an unsent change with a mutation on its way keeps its content, and nothing is on its way', { ...unsent, sent: onItsWay }, ofNobody({ title: 'device' }, 2000)],
    ['a record the account never had stays as it is', neverSent, neverSent],
    ['a record whose first mutation is on its way keeps its content, and nothing is on its way', { ...neverSent, sent }, ofNobody({ title: 'device' }, 2000)],
    ['a delete that waits to be sent is carried out', { ...unsent, doc: null }, undefined],
    ['a delete that is on its way is carried out', { ...unsent, doc: null, sent: { ...onItsWay, doc: null } }, undefined],
    ['a delete of a record whose first mutation is on its way is carried out', { ...neverSent, doc: null, sent }, undefined],
    ["a swapped record keeps the account's version, which it showed", swapped, ofNobody({ title: 'account' }, 3000)],
    ['a swapped record that the account deleted keeps the swap', deletedInAccount, ofNobody({ title: 'swap' }, 2500)],
    ['a swapped record of which the account has no trace keeps the swap', noTrace, ofNobody({ title: 'swap' }, 2500)],
    ['a refused change to a record the account has keeps its content, and the refusal goes', { ...unsent, rejected: 'account-full' }, ofNobody({ title: 'device' }, 2000)],
    ['a refused record the account never had keeps its content, and the refusal goes', { ...neverSent, rejected: 'too-large' }, ofNobody({ title: 'device' }, 2000)],
  ])('A17: %s', (_, record, forgotten) => {
    expect(forget(record)).toEqual(forgotten)
  })

  it.each([synced, unsent, neverSent, swapped, deletedInAccount, noTrace])('A17: what the record showed is what it shows afterwards, as a record no account ever had (%#)', (record) => {
    const forgotten = forget(record)
    expect(forgotten && ofNoAccount(forgotten)).toBe(true)
    expect(forgotten && showing(forgotten).doc).toEqual(showing(record).doc)
  })
})

describe('the swap of a record when the device forgets the account', () => {
  const freshId = ({ kind, id }: { kind: string; id: string }) => `fresh ${kind} for ${id}`
  const swappedWith = (kind: DeviceRecord['kind'], doc: Content): DeviceRecord => ({ ...swapped, kind, account, swap: { doc, savedAt: 2500 } })

  it.each<[string, DeviceRecord['kind'], Content, Content]>([
    ['an exercise', 'exercise', { exercise: { id: 'ex', title: 'swap' } }, { exercise: { id: 'fresh exercise for ex', title: 'swap' } }],
    [
      'an exercise with the document it was written as',
      'exercise',
      { exercise: { id: 'ex', title: 'swap' }, source: { editor: 'sheet', doc: { id: 'ex', bars: 2 } } },
      { exercise: { id: 'fresh exercise for ex', title: 'swap' }, source: { editor: 'sheet', doc: { id: 'fresh exercise for ex', bars: 2 } } },
    ],
    ['a routine', 'routine', { id: 'ex', name: 'swap', items: [{ id: 'i1' }] }, { id: 'fresh routine for ex', name: 'swap', items: [{ id: 'i1' }] }],
  ])('A17: beside the version that was shown it becomes %s of its own that no account ever had, under a fresh id which its content names too', (_, kind, doc, copied) => {
    const own = swapOfItsOwn(swappedWith(kind, doc), freshId)
    expect(own).toEqual({ kind, id: `fresh ${kind} for ex`, arrival: 0, state: 'unsent', doc: copied, savedAt: 2500, base: null })
    expect(own && ofNoAccount(own)).toBe(true)
  })

  it.each<[string, DeviceRecord['kind'], Content, Content]>([
    ['an exercise', 'exercise', { exercise: 'of a later form', source: 'too', more: 1 }, { exercise: 'of a later form', source: 'too', more: 1 }],
    ['an exercise that names its id where this version does', 'exercise', { exercise: { id: 'ex', bars: 'later' }, more: 1 }, { exercise: { id: 'fresh exercise for ex', bars: 'later' }, more: 1 }],
    ['a routine', 'routine', { id: 'ex', parts: 'later' }, { id: 'fresh routine for ex', parts: 'later' }],
  ])('D10: what this version of the app cannot read of %s goes with it as it is', (_, kind, doc, copied) => {
    expect(swapOfItsOwn(swappedWith(kind, doc), freshId)).toMatchObject({ id: `fresh ${kind} for ex`, doc: copied })
  })

  it.each<[string, DeviceRecord]>([
    ['is synced', synced],
    ['is unsent', unsent],
    ["has a swap whose account's version is a deleted one: the swap is the record then", deletedInAccount],
    ['has a swap of which the account has no trace: the swap is the record then', noTrace],
  ])('A17: there is none beside a record that %s', (_, record) => {
    expect(swapOfItsOwn(record, freshId)).toBeUndefined()
  })

  it.each<DeviceRecord['kind']>(['settings', 'routine-prefs'])('Y7: a record of the kind %s never has one: there is one place for it, and no id to give', (kind) => {
    expect(swapOfItsOwn(swappedWith(kind, {}), freshId)).toBeUndefined()
  })
})

describe('what a record shows', () => {
  it('is its content while it is synced or unsent, and nothing while its delete waits to be sent', () => {
    expect(shown(synced)).toEqual({ title: 'account' })
    expect(shown(unsent)).toEqual({ title: 'device' })
    expect(shown({ ...unsent, doc: null })).toBeNull()
  })

  it("W1: is the account's version while it is swapped, never the swap", () => {
    expect(shown(swapped)).toEqual({ title: 'account' })
    expect(shown(deletedInAccount)).toBeNull()
    expect(shown(noTrace)).toBeNull()
  })

  it('W1: carries no mark while it has no swap', () => {
    expect(showing(synced)).toEqual({ doc: { title: 'account' } })
    expect(showing(unsent)).toEqual({ doc: { title: 'device' } })
    expect(showing({ ...unsent, doc: null })).toEqual({ doc: null })
  })

  it("W3: is the account's version, with the mark for the swap that is set aside beside it", () => {
    expect(showing(swapped)).toEqual({ doc: { title: 'account' }, swap: 'beside' })
  })

  it.each<[string, DeviceRecord]>([
    ["the account's version is a deleted one", deletedInAccount],
    ['the account has no trace of the record', noTrace],
  ])("W2: is the swap alone, with the mark and for its own catalog only, when %s", (_, record) => {
    expect(showing(record)).toEqual({ doc: { title: 'swap' }, swap: 'alone' })
    expect(shown(record)).toBeNull()
  })

  it('is its content also when that is a value which counts as false', () => {
    expect(shown({ ...swapped, account: { ...account, doc: 0 } })).toBe(0)
    expect(shown({ ...synced, doc: '' })).toBe('')
  })
})

describe('what an editor remembers of the record it opens', () => {
  it("Y12: is the record's arrival, or that there was no record", () => {
    expect(seen(synced)).toEqual({ arrival: ARRIVAL })
    expect(seen(undefined)).toBeNull()
  })
})

describe('reading a stored record', () => {
  const stored: DeviceRecord[] = [
    synced,
    unsent,
    neverSent,
    { ...unsent, doc: null },
    { ...unsent, sent: onItsWay },
    { ...unsent, rejected: 'account-full' },
    { ...unsent, sent: onItsWay, rejected: 'too-large' },
    swapped,
    deletedInAccount,
    noTrace,
    { ...synced, arrival: 0, base: 0 },
  ]

  it.each(stored.map((record) => [JSON.stringify(record), record] as const))('D10: reads what the device writes: %s', (_, record) => {
    expect(parseDeviceRecord(record)).toEqual({ ok: true, value: record })
    // Also after a trip through JSON, which is how a test or an export would hold it.
    expect(parseDeviceRecord(JSON.parse(JSON.stringify(record)))).toEqual({ ok: true, value: record })
  })

  it('D10: hands the content on as it is, without looking inside', () => {
    const read = parseDeviceRecord(synced)
    expect(read.ok && read.value.state === 'synced' && read.value.doc).toBe(synced.state === 'synced' && synced.doc)
  })

  it('D10: leaves out what a record of its state does not have', () => {
    expect(parseDeviceRecord({ ...synced, swap: 1, sent: onItsWay, more: true })).toEqual({ ok: true, value: synced })
    expect(parseDeviceRecord({ ...unsent, account, swap: 1 })).toEqual({ ok: true, value: unsent })
    expect(parseDeviceRecord({ ...swapped, doc: 1, base: 3 })).toEqual({ ok: true, value: swapped })
  })

  const mutation = (change: object) => ({ ...unsent, sent: { ...onItsWay, ...change } })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['a text', 'record'],
    ['a list', [synced]],
    ['an unknown kind', { ...synced, kind: 'recording' }],
    ['no kind', { ...synced, kind: undefined }],
    ['an empty id', { ...synced, id: '' }],
    ['an id that is no text', { ...synced, id: 7 }],
    ['no arrival', { ...synced, arrival: undefined }],
    ['an arrival below 0', { ...synced, arrival: -1 }],
    ['an arrival that is no whole number', { ...synced, arrival: 1.5 }],
    ['an arrival that is no number', { ...synced, arrival: '4' }],
    ['an unknown state', { ...synced, state: 'pending' }],
    ['no state', { ...synced, state: undefined }],
    ['synced without content', { ...synced, doc: undefined }],
    ['synced with the content of a deleted record', { ...synced, doc: null }],
    ['synced without the time it was saved', { ...synced, savedAt: undefined }],
    ['synced with a time that is no number', { ...synced, savedAt: Number.NaN }],
    ['synced without a version', { ...synced, base: null }],
    ['synced with a version below 0', { ...synced, base: -1 }],
    ['synced with a version that is no whole number', { ...synced, base: 7.5 }],
    ['unsent with content left out', { ...unsent, doc: undefined }],
    ['unsent without the time it was saved', { ...unsent, savedAt: '2000' }],
    ['unsent with the version left out', { ...unsent, base: undefined }],
    ['unsent with a version below 0', { ...unsent, base: -1 }],
    ['unsent with a mutation that is none', { ...unsent, sent: { mutationId: 'm1' } }],
    ['unsent with a mutation for another id', mutation({ id: 'other' })],
    ['unsent with a mutation for another kind', mutation({ kind: 'routine' })],
    ['unsent with an unknown refusal', { ...unsent, rejected: 'forbidden' }],
    ["swapped with the account's version left out", { ...swapped, account: undefined }],
    ["swapped with an account's version that is none", { ...swapped, account: { version: 8 } }],
    ['swapped without a swap', { ...swapped, swap: undefined }],
    ['swapped with a swap that has no content', { ...swapped, swap: { savedAt: 2500 } }],
    ['swapped with a swap that is a delete', { ...swapped, swap: { doc: null, savedAt: 2500 } }],
    ['swapped with a swap without its time', { ...swapped, swap: { doc: { title: 'swap' } } }],
  ])('D10: does not read %s as a record', (_, value) => {
    expect(parseDeviceRecord(value)).toEqual({ ok: false })
  })
})
