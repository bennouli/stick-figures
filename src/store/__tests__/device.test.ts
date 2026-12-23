import { describe, expect, it } from 'vitest'
import { inIndexedDB, otherTab, startAgain, storeAsItIs, storeInMeta } from '../../test/tabs'
import { ARRIVAL } from '../database'
import { ACCOUNT, CURSOR, connecting, connection, type Device, type DeviceStep, onRecords, readRemembered, rememberedWrites, removingAccountData } from '../device'
import { deviceStore } from '../deviceStore'
import { type Held, nameOf, saving } from '../held'
import type { DeviceRecord } from '../record'

// What a device remembers beside its records, and the two steps that change whose its records are: connecting
// it to an account, and removing an account's data from it.

const meta = (entries: Record<string, unknown>) => new Map(Object.entries(entries))
const device = (remembered: Device['remembered'], ...records: DeviceRecord[]): Device => ({ held: holding(records), remembered, unreadable: new Set() })
const holding = (records: DeviceRecord[]): Held => new Map(records.map((record) => [nameOf(record), record]))
/** A step that sets the cursor of the account the device is connected to, as a pull that was stored does. */
const pulledUpTo =
  (cursor: number): DeviceStep<void> =>
  ({ remembered }) => ({ changes: [], remembered: { ...remembered, ...(remembered.connected && { connected: { ...remembered.connected, cursor } }) }, answer: undefined })
/** What `meta` holds for sync at this moment. */
const stored = async () => {
  const held = (await inIndexedDB()).meta
  return { arrival: held.get(ARRIVAL), account: held.get(ACCOUNT), cursor: held.get(CURSOR) }
}

describe('what a device remembers', () => {
  it('D1: is read from meta: the counter of arrivals, the account it is connected to, and its cursor', () => {
    expect(readRemembered(meta({ arrival: 12, account: 'anna', cursor: 40 }))).toEqual({ arrival: 12, connected: { account: 'anna', cursor: 40 } })
    expect(readRemembered(meta({ arrival: 12, account: 'anna' }))).toEqual({ arrival: 12, connected: { account: 'anna' } })
    expect(readRemembered(meta({ arrival: 0, account: 'anna', cursor: 0 }))).toEqual({ arrival: 0, connected: { account: 'anna', cursor: 0 } })
  })

  it('D1: a device that has stored nothing for sync is connected to no account, and its counter is at 0', () => {
    expect(readRemembered(meta({}))).toEqual({ arrival: 0 })
    expect(readRemembered(meta({ arrival: 3 }))).toEqual({ arrival: 3 })
  })

  it('D1: a cursor is never without its account', () => {
    expect(readRemembered(meta({ arrival: 3, cursor: 40 }))).toEqual({ arrival: 3 })
  })

  it.each<[string, Record<string, unknown>, unknown]>([
    ['a counter that is no whole number', { arrival: 1.5, account: 'anna' }, { arrival: 0, connected: { account: 'anna' } }],
    ['a counter below 0', { arrival: -1 }, { arrival: 0 }],
    ['a counter that is a text', { arrival: '7' }, { arrival: 0 }],
    ['an account that is no text', { arrival: 1, account: 7, cursor: 2 }, { arrival: 1 }],
    ['an account that is an empty text', { arrival: 1, account: '', cursor: 2 }, { arrival: 1 }],
    ['a cursor that is no whole number', { arrival: 1, account: 'anna', cursor: 2.5 }, { arrival: 1, connected: { account: 'anna' } }],
    ['a cursor below 0', { arrival: 1, account: 'anna', cursor: -2 }, { arrival: 1, connected: { account: 'anna' } }],
    ['a cursor that is a text', { arrival: 1, account: 'anna', cursor: '2' }, { arrival: 1, connected: { account: 'anna' } }],
  ])('D1: %s counts as not there', (_, held, read) => {
    expect(readRemembered(meta(held))).toEqual(read)
  })

  it('D1: only what differs from what meta holds is written, and what is no longer remembered is removed', () => {
    const before = { arrival: 3, connected: { account: 'anna', cursor: 40 } }
    const held = meta({ arrival: 3, account: 'anna', cursor: 40 })
    expect(rememberedWrites(held, before)).toEqual([])
    expect(rememberedWrites(held, { ...before, arrival: 4 })).toEqual([[ARRIVAL, 4]])
    expect(rememberedWrites(held, { arrival: 3, connected: { account: 'anna', cursor: 41 } })).toEqual([[CURSOR, 41]])
    expect(rememberedWrites(held, { arrival: 3, connected: { account: 'anna' } })).toEqual([[CURSOR, undefined]])
    expect(rememberedWrites(held, { arrival: 3 })).toEqual([
      [ACCOUNT, undefined],
      [CURSOR, undefined],
    ])
    expect(rememberedWrites(meta({ arrival: 3 }), before)).toEqual([
      [ACCOUNT, 'anna'],
      [CURSOR, 40],
    ])
  })

  it('D1: what meta holds and was not read is put right with the next write: nothing that counted as not there stays stored', () => {
    expect(rememberedWrites(meta({ arrival: 3, cursor: 40 }), { arrival: 3 })).toEqual([[CURSOR, undefined]])
    expect(rememberedWrites(meta({ arrival: '7', account: 7 }), { arrival: 0 })).toEqual([
      [ARRIVAL, 0],
      [ACCOUNT, undefined],
    ])
  })

  it('A10: a cursor that meta holds without an account never becomes the cursor of the account the device is connected to later', async () => {
    // No step of this app leaves such a cursor.
    await storeInMeta(CURSOR, 40)
    await startAgain()

    expect(await deviceStore().carryOut(connecting('ben'))).toBe('connected')

    expect(await stored()).toEqual({ arrival: 0, account: 'ben', cursor: undefined })
    expect(await deviceStore().carryOut(connection)).toEqual({ account: 'ben' })
  })
})

// Records of one exercise as a device can hold them. Only the first is one that no account ever had.
const KEY = { kind: 'exercise', id: 'a' } as const
const neverSent: DeviceRecord = { ...KEY, arrival: 0, state: 'unsent', doc: { title: 'a' }, savedAt: 1, base: null }
const fromAnAccount: Array<[string, DeviceRecord]> = [
  ['a synced record', { ...KEY, arrival: 1, state: 'synced', doc: { title: 'a' }, savedAt: 1, base: 3 }],
  ['an unsent change to a record an account has', { ...neverSent, base: 3 }],
  ['a record with a mutation on its way', { ...neverSent, sent: { mutationId: 'm1', ...KEY, base: null, doc: { title: 'a' }, savedAt: 1 } }],
  ['a swapped record', { ...KEY, arrival: 1, state: 'swapped', account: null, swap: { doc: { title: 'a' }, savedAt: 1 } }],
]

describe('connecting a device to an account', () => {
  it('Y3: a device that was never connected is connected to no account', async () => {
    expect(await deviceStore().carryOut(connection)).toBeUndefined()
    expect(await stored()).toEqual({ arrival: 0, account: undefined, cursor: undefined })
  })

  it('A11: a device that is connected to nobody is connected, with no cursor, so that its first pull is a complete one, and keeps what it holds', async () => {
    deviceStore().change(saving(KEY, { title: 'a' }, null, 1))

    expect(await deviceStore().carryOut(connecting('anna'))).toBe('connected')

    expect(await deviceStore().carryOut(connection)).toEqual({ account: 'anna' })
    expect(await stored()).toEqual({ arrival: 0, account: 'anna', cursor: undefined })
    expect((await inIndexedDB()).records).toEqual([neverSent])
  })

  it('A7: the device is still connected to its account after a restart', async () => {
    await deviceStore().carryOut(connecting('anna'))
    await deviceStore().carryOut(pulledUpTo(40))

    await startAgain()

    expect(await deviceStore().carryOut(connection)).toEqual({ account: 'anna', cursor: 40 })
  })

  it('A9: connecting to the account the device is connected to already resumes: nothing changes, and the cursor stays', async () => {
    await deviceStore().carryOut(connecting('anna'))
    await deviceStore().carryOut(pulledUpTo(40))

    expect(await deviceStore().carryOut(connecting('anna'))).toBe('resumed')

    expect(await deviceStore().carryOut(connection)).toEqual({ account: 'anna', cursor: 40 })
  })

  it('A10: connecting to another account while the device is connected to one changes nothing, and says that the device holds another account’s data', async () => {
    await deviceStore().carryOut(connecting('anna'))
    await deviceStore().carryOut(pulledUpTo(40))
    deviceStore().change(saving(KEY, { title: 'a' }, null, 1))
    await deviceStore().settled()
    const before = await inIndexedDB()

    expect(await deviceStore().carryOut(connecting('ben'))).toBe('holds-another')

    expect(await inIndexedDB()).toEqual(before)
    expect(await deviceStore().carryOut(connection)).toEqual({ account: 'anna', cursor: 40 })
  })

  it.each(fromAnAccount)('A10: a device that names no account and yet holds %s cannot be connected: what it holds came from an account, and has to be removed first', async (_, record) => {
    // No step of this app leaves such a device. One that is found like this shows what it holds and syncs with nobody.
    await storeAsItIs(record)
    await storeAsItIs({ ...neverSent, id: 'b' })
    await startAgain()
    const before = await inIndexedDB()

    expect(await deviceStore().carryOut(connecting('ben'))).toBe('holds-another')

    expect(await inIndexedDB()).toEqual(before)
    expect(deviceStore().records().size).toBe(2)
    expect(await deviceStore().carryOut(connection)).toBeUndefined()

    await deviceStore().carryOut(removingAccountData)
    expect(await deviceStore().carryOut(connecting('ben'))).toBe('connected')
    expect((await inIndexedDB()).records).toEqual([])
  })

  it('the step says what a device remembers afterwards, and touches no record', () => {
    const connected = { arrival: 7, connected: { account: 'anna', cursor: 40 } }
    expect(connecting('anna')(device({ arrival: 7 }, neverSent))).toEqual({ changes: [], remembered: { arrival: 7, connected: { account: 'anna' } }, answer: 'connected' })
    expect(connecting('anna')(device(connected, neverSent))).toEqual({ changes: [], answer: 'resumed' })
    expect(connecting('ben')(device(connected))).toEqual({ changes: [], answer: 'holds-another' })
    for (const [, record] of fromAnAccount) expect(connecting('ben')(device({ arrival: 7 }, neverSent, { ...record, id: 'b' }))).toEqual({ changes: [], answer: 'holds-another' })
    expect(connection(device(connected))).toEqual({ changes: [], answer: { account: 'anna', cursor: 40 } })
  })

  it('a step on the records is a step on the device that remembers what it remembered', () => {
    const step = onRecords(saving({ kind: 'settings', id: 'user' }, { autofill: true }, null, 1))
    expect(step(device({ arrival: 7 }))).toEqual({ changes: [[{ kind: 'settings', id: 'user' }, expect.objectContaining({ state: 'unsent' })]], answer: undefined })
  })
})

describe('removing an account’s data from the device', () => {
  /** A device that is connected to an account, has pulled, and holds an exercise and the user settings. */
  async function connectedDevice() {
    await deviceStore().carryOut(connecting('anna'))
    await deviceStore().carryOut(pulledUpTo(40))
    await deviceStore().carryOut(({ remembered }) => ({ changes: [], remembered: { ...remembered, arrival: 7 }, answer: undefined }))
    deviceStore().change(saving(KEY, { title: 'a' }, null, 1))
    deviceStore().change(saving({ kind: 'settings', id: 'user' }, { autofill: false, voices: 'separate' }, null, 1))
    await deviceStore().settled()
  }

  it('A14: every record, the user settings among them, the cursor and the remembered account go, in one step, and the device is connected to nobody', async () => {
    await connectedDevice()

    await deviceStore().carryOut(removingAccountData)

    expect(await inIndexedDB()).toEqual({ records: [], meta: new Map([[ARRIVAL, 7]]) })
    expect(deviceStore().records().size).toBe(0)
    expect(await deviceStore().carryOut(connection)).toBeUndefined()
  })

  it('A14: what is stored in a form this version of the app cannot read goes too: nothing of the account stays on the device', async () => {
    await connectedDevice()
    await storeAsItIs({ kind: 'exercise', id: 'newer', arrival: 4, state: 'from-a-newer-version' })
    await storeAsItIs({ kind: 'recording', id: 'r', anything: true })

    await deviceStore().carryOut(removingAccountData)

    expect((await inIndexedDB()).records).toEqual([])
  })

  it('A14: every other open tab learns of it like of any change, and the device settings in localStorage are not touched', async () => {
    await connectedDevice()
    localStorage.setItem('stick-figures.editor.controls', 'hidden')
    const tab = await otherTab()
    expect(tab.records().size).toBe(2)

    await deviceStore().carryOut(removingAccountData)
    await tab.settled()

    expect(tab.records().size).toBe(0)
    expect({ ...localStorage }).toEqual({ 'stick-figures.editor.controls': 'hidden' })
  })

  it('A14: the counter of arrivals stays where it is: a number is never handed out twice', async () => {
    await connectedDevice()
    await deviceStore().carryOut(removingAccountData)
    expect((await stored()).arrival).toBe(7)
  })

  it('A14: on a device that is connected to nobody and holds nothing of an account there is no account’s data: nothing is removed', async () => {
    deviceStore().change(saving(KEY, { title: 'a' }, null, 1))
    await deviceStore().settled()

    await deviceStore().carryOut(removingAccountData)

    expect((await inIndexedDB()).records).toEqual([neverSent])
  })

  it('the step clears the records and keeps the counter, and on a device with nothing of an account it does nothing', () => {
    const connected = { arrival: 7, connected: { account: 'anna', cursor: 40 } }
    expect(removingAccountData(device(connected, neverSent))).toEqual({ clear: true, changes: [], remembered: { arrival: 7 }, answer: undefined })
    for (const [, record] of fromAnAccount) expect(removingAccountData(device({ arrival: 7 }, record))).toEqual({ clear: true, changes: [], remembered: { arrival: 7 }, answer: undefined })
    expect(removingAccountData(device({ arrival: 7 }, neverSent))).toEqual({ changes: [], answer: undefined })
  })
})
