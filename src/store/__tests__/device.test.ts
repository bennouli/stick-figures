import { describe, expect, it } from 'vitest'
import { inIndexedDB, startAgain } from '../../test/tabs'
import { ARRIVAL } from '../database'
import { ACCOUNT, CURSOR, connecting, connection, type Device, type DeviceStep, disconnecting, onRecords, readRemembered, rememberedWrites } from '../device'
import { deviceStore } from '../deviceStore'
import { saving } from '../held'

// What a device remembers beside its records, and the steps that connect it to an account and disconnect it.

const meta = (entries: Record<string, unknown>) => new Map(Object.entries(entries))
const device = (remembered: Device['remembered']): Device => ({ held: new Map(), remembered, unreadable: new Set() })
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

  it('D1: only what differs is written to meta, and what is no longer remembered is removed', () => {
    const before = { arrival: 3, connected: { account: 'anna', cursor: 40 } }
    expect(rememberedWrites(before, before)).toEqual([])
    expect(rememberedWrites(before, { ...before, arrival: 4 })).toEqual([[ARRIVAL, 4]])
    expect(rememberedWrites(before, { arrival: 3, connected: { account: 'anna', cursor: 41 } })).toEqual([[CURSOR, 41]])
    expect(rememberedWrites(before, { arrival: 3, connected: { account: 'anna' } })).toEqual([[CURSOR, undefined]])
    expect(rememberedWrites(before, { arrival: 3 })).toEqual([
      [ACCOUNT, undefined],
      [CURSOR, undefined],
    ])
    expect(rememberedWrites({ arrival: 3 }, before)).toEqual([
      [ACCOUNT, 'anna'],
      [CURSOR, 40],
    ])
  })
})

describe('connecting a device to an account', () => {
  it('Y3: a device that was never connected is connected to no account', async () => {
    expect(await deviceStore().carryOut(connection)).toBeUndefined()
    expect(await stored()).toEqual({ arrival: 0, account: undefined, cursor: undefined })
  })

  it('Y1: connecting stores the account, with no cursor, so that the first pull is a complete one, and it is still there after a restart', async () => {
    await deviceStore().carryOut(connecting('anna'))
    expect(await deviceStore().carryOut(connection)).toEqual({ account: 'anna' })
    expect(await stored()).toEqual({ arrival: 0, account: 'anna', cursor: undefined })

    await startAgain()
    expect(await deviceStore().carryOut(connection)).toEqual({ account: 'anna' })
  })

  it('A9: connecting to the account the device is connected to changes nothing: the cursor stays', async () => {
    await deviceStore().carryOut(connecting('anna'))
    await deviceStore().carryOut(pulledUpTo(40))

    await deviceStore().carryOut(connecting('anna'))

    expect(await deviceStore().carryOut(connection)).toEqual({ account: 'anna', cursor: 40 })
  })

  it('A10: connecting to another account forgets the cursor of the one before', async () => {
    await deviceStore().carryOut(connecting('anna'))
    await deviceStore().carryOut(pulledUpTo(40))

    await deviceStore().carryOut(connecting('ben'))

    expect(await deviceStore().carryOut(connection)).toEqual({ account: 'ben' })
    expect(await stored()).toEqual({ arrival: 0, account: 'ben', cursor: undefined })
  })

  it('A14: disconnecting forgets the account and its cursor, and leaves the records and the counter of arrivals as they are', async () => {
    deviceStore().change(saving({ kind: 'settings', id: 'user' }, { autofill: true, voices: 'single' }, null, 1))
    await deviceStore().carryOut(({ remembered }) => ({ changes: [], remembered: { ...remembered, arrival: 7 }, answer: undefined }))
    await deviceStore().carryOut(connecting('anna'))
    await deviceStore().carryOut(pulledUpTo(40))

    await deviceStore().carryOut(disconnecting)

    expect(await deviceStore().carryOut(connection)).toBeUndefined()
    expect(await stored()).toEqual({ arrival: 7, account: undefined, cursor: undefined })
    expect((await inIndexedDB()).records).toHaveLength(1)
  })

  it('the steps say what a device remembers afterwards, and touch no record', () => {
    const connected = { arrival: 7, connected: { account: 'anna', cursor: 40 } }
    expect(connecting('ben')(device(connected))).toEqual({ changes: [], remembered: { arrival: 7, connected: { account: 'ben' } }, answer: undefined })
    expect(connecting('anna')(device(connected))).toEqual({ changes: [], remembered: connected, answer: undefined })
    expect(disconnecting(device(connected))).toEqual({ changes: [], remembered: { arrival: 7 }, answer: undefined })
    expect(connection(device(connected))).toEqual({ changes: [], answer: { account: 'anna', cursor: 40 } })
  })

  it('a step on the records is a step on the device that remembers what it remembered', () => {
    const step = onRecords(saving({ kind: 'settings', id: 'user' }, { autofill: true }, null, 1))
    expect(step(device({ arrival: 7 }))).toEqual({ changes: [[{ kind: 'settings', id: 'user' }, expect.objectContaining({ state: 'unsent' })]], answer: undefined })
  })
})
