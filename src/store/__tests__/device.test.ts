import { describe, expect, it } from 'vitest'
import { inIndexedDB, otherTab, startAgain, storeAsItIs, storeInMeta } from '../../test/tabs'
import { ARRIVAL } from '../database'
import {
  ACCOUNT,
  type Account,
  type Connected,
  CURSOR,
  connecting,
  connection,
  type Device,
  type DeviceStep,
  EMAIL,
  forgettingAccount,
  onRecords,
  REMOVALS,
  readRemembered,
  rememberedWrites,
  removingAccountData,
  SESSION,
  type Session,
  syncing,
  WAITING,
  WAITING_EMAIL,
} from '../device'
import { deviceStore } from '../deviceStore'
import { type Held, nameOf, saving } from '../held'
import type { DeviceRecord } from '../record'

// What a device remembers beside its records, and the two steps that change whose its records are: connecting
// it to an account, and removing an account's data from it.

const ANNA: Account = { id: 'anna', email: 'anna@example.com' }
const BEN: Account = { id: 'ben', email: 'ben@example.com' }
/** What a device remembers of Anna's account while its session is believed to hold. */
const annas = (more: Partial<Connected> = {}): Connected => ({ account: 'anna', email: 'anna@example.com', session: 'holds', ...more })
/** What `meta` holds for a device that is connected to Anna's account. */
const ANNAS = { account: 'anna', email: 'anna@example.com' }

const meta = (entries: Record<string, unknown>) => new Map(Object.entries(entries))
const device = (remembered: Device['remembered'], ...records: DeviceRecord[]): Device => ({ held: holding(records), remembered, unreadable: new Set() })
const holding = (records: DeviceRecord[]): Held => new Map(records.map((record) => [nameOf(record), record]))
/** A step that changes what the device remembers of the account it is connected to, as a step of a sync run or of the account page does. */
const remembering =
  (change: Partial<Connected>): DeviceStep<void> =>
  ({ remembered }) => ({ changes: [], remembered: { ...remembered, ...(remembered.connected && { connected: { ...remembered.connected, ...change } }) }, answer: undefined })
/** A step that sets the cursor of the account the device is connected to, as a pull that was stored does. */
const pulledUpTo = (cursor: number) => remembering({ cursor })
/** A step that says what the device knows of its session. */
const withSession = (session: Session) => remembering({ session })
/** What `meta` holds for sync at this moment. */
const stored = async () => {
  const held = (await inIndexedDB()).meta
  return { arrival: held.get(ARRIVAL), account: held.get(ACCOUNT), cursor: held.get(CURSOR) }
}
/** Everything `meta` holds at this moment, by name. */
const allStored = async () => Object.fromEntries((await inIndexedDB()).meta)

describe('what a device remembers', () => {
  it('D1: is read from meta: the counter of arrivals, the account it is connected to with its address, and its cursor', () => {
    expect(readRemembered(meta({ arrival: 12, ...ANNAS, cursor: 40 }))).toEqual({ arrival: 12, connected: annas({ cursor: 40 }) })
    expect(readRemembered(meta({ arrival: 12, ...ANNAS }))).toEqual({ arrival: 12, connected: annas() })
    expect(readRemembered(meta({ arrival: 0, ...ANNAS, cursor: 0 }))).toEqual({ arrival: 0, connected: annas({ cursor: 0 }) })
  })

  it('D1: a device that has stored nothing for sync is connected to no account, and its counter is at 0', () => {
    expect(readRemembered(meta({}))).toEqual({ arrival: 0 })
    expect(readRemembered(meta({ arrival: 3 }))).toEqual({ arrival: 3 })
  })

  it('D1: a cursor is never without its account', () => {
    expect(readRemembered(meta({ arrival: 3, cursor: 40 }))).toEqual({ arrival: 3 })
  })

  it('A7: an account is never without its address, and nothing that is known of a session is without its account', () => {
    expect(readRemembered(meta({ arrival: 3, account: 'anna', cursor: 40 }))).toEqual({ arrival: 3 })
    expect(readRemembered(meta({ arrival: 3, email: 'anna@example.com', session: 'ended' }))).toEqual({ arrival: 3 })
    expect(readRemembered(meta({ arrival: 3, session: 'waiting', waiting: 'ben', 'waiting-email': 'ben@example.com' }))).toEqual({ arrival: 3 })
  })

  it.each<[string, Record<string, unknown>, Session]>([
    ['is believed to hold while nothing says otherwise', {}, 'holds'],
    ['has ended', { session: 'ended' }, 'ended'],
    ['has ended, and another account waits for the user’s answer', { session: 'waiting', waiting: 'ben', 'waiting-email': 'ben@example.com' }, { waiting: BEN }],
    ['is believed to hold, and the device has asked for the account to be deleted', { session: 'asked' }, 'asked'],
    ['holds, as a request to delete the account never arrived', { session: 'missed' }, 'missed'],
  ])('A8: the session of the account %s', (_, held, session) => {
    expect(readRemembered(meta({ arrival: 1, ...ANNAS, ...held }))).toEqual({ arrival: 1, connected: annas({ session }) })
  })

  it.each<[string, Record<string, unknown>, unknown]>([
    ['a counter that is no whole number', { arrival: 1.5, ...ANNAS }, { arrival: 0, connected: annas() }],
    ['a counter below 0', { arrival: -1 }, { arrival: 0 }],
    ['a counter that is a text', { arrival: '7' }, { arrival: 0 }],
    ['an account that is no text', { arrival: 1, ...ANNAS, account: 7, cursor: 2 }, { arrival: 1 }],
    ['an account that is an empty text', { arrival: 1, ...ANNAS, account: '', cursor: 2 }, { arrival: 1 }],
    ['an address that is no text', { arrival: 1, ...ANNAS, email: 7, cursor: 2 }, { arrival: 1 }],
    ['an address that is an empty text', { arrival: 1, ...ANNAS, email: '', cursor: 2 }, { arrival: 1 }],
    ['a cursor that is no whole number', { arrival: 1, ...ANNAS, cursor: 2.5 }, { arrival: 1, connected: annas() }],
    ['a cursor below 0', { arrival: 1, ...ANNAS, cursor: -2 }, { arrival: 1, connected: annas() }],
    ['a cursor that is a text', { arrival: 1, ...ANNAS, cursor: '2' }, { arrival: 1, connected: annas() }],
    ['a word about the session that this version does not write', { arrival: 1, ...ANNAS, session: 7 }, { arrival: 1, connected: annas() }],
    ['an account that waits where no session is said to have ended', { arrival: 1, ...ANNAS, waiting: 'ben', 'waiting-email': 'ben@example.com' }, { arrival: 1, connected: annas() }],
  ])('D1: %s counts as not there', (_, held, read) => {
    expect(readRemembered(meta(held))).toEqual(read)
  })

  it.each<[string, Record<string, unknown>]>([
    ['without an id', { 'waiting-email': 'ben@example.com' }],
    ['without an address', { waiting: 'ben' }],
    ['whose id is no text', { waiting: 7, 'waiting-email': 'ben@example.com' }],
    ['whose address is an empty text', { waiting: 'ben', 'waiting-email': '' }],
  ])('A10: an account that waits %s is none: the session has ended, and nobody waits', (_, waiting) => {
    expect(readRemembered(meta({ arrival: 1, ...ANNAS, session: 'waiting', ...waiting }))).toEqual({ arrival: 1, connected: annas({ session: 'ended' }) })
  })

  it('D1: only what differs from what meta holds is written, and what is no longer remembered is removed', () => {
    const before = { arrival: 3, connected: annas({ cursor: 40 }) }
    const held = meta({ arrival: 3, ...ANNAS, cursor: 40 })
    expect(rememberedWrites(held, before)).toEqual([])
    expect(rememberedWrites(held, { ...before, arrival: 4 })).toEqual([[ARRIVAL, 4]])
    expect(rememberedWrites(held, { arrival: 3, connected: annas({ cursor: 41 }) })).toEqual([[CURSOR, 41]])
    expect(rememberedWrites(held, { arrival: 3, connected: annas() })).toEqual([[CURSOR, undefined]])
    expect(rememberedWrites(held, { arrival: 3 })).toEqual([
      [ACCOUNT, undefined],
      [EMAIL, undefined],
      [CURSOR, undefined],
    ])
    expect(rememberedWrites(meta({ arrival: 3 }), before)).toEqual([
      [ACCOUNT, 'anna'],
      [EMAIL, 'anna@example.com'],
      [CURSOR, 40],
    ])
  })

  it('A8: what the device knows of its session is written under names of its own, and removed when the session holds again', () => {
    const held = meta({ arrival: 3, ...ANNAS })
    expect(rememberedWrites(held, { arrival: 3, connected: annas({ session: 'ended' }) })).toEqual([[SESSION, 'ended']])
    const waiting = rememberedWrites(held, { arrival: 3, connected: annas({ session: { waiting: BEN } }) })
    expect(waiting).toEqual([
      [SESSION, 'waiting'],
      [WAITING, 'ben'],
      [WAITING_EMAIL, 'ben@example.com'],
    ])
    const asked = meta({ arrival: 3, ...ANNAS, ...Object.fromEntries(waiting) })
    expect(rememberedWrites(asked, { arrival: 3, connected: annas({ session: { waiting: BEN } }) })).toEqual([])
    expect(rememberedWrites(asked, { arrival: 3, connected: annas({ session: 'ended' }) })).toEqual([
      [SESSION, 'ended'],
      [WAITING, undefined],
      [WAITING_EMAIL, undefined],
    ])
    expect(rememberedWrites(asked, { arrival: 3, connected: annas() })).toEqual([
      [SESSION, undefined],
      [WAITING, undefined],
      [WAITING_EMAIL, undefined],
    ])
  })

  it.each(['asked', 'missed'] as const)('A19: that the account was asked to be deleted, and what came of it, is part of what is remembered of the account, and goes with it: %s', (session) => {
    const written = rememberedWrites(meta({ arrival: 3, ...ANNAS }), { arrival: 3, connected: annas({ session }) })
    expect(written).toEqual([[SESSION, session]])
    const held = meta({ arrival: 3, ...ANNAS, ...Object.fromEntries(written) })
    expect(rememberedWrites(held, { arrival: 3, connected: annas() })).toEqual([[SESSION, undefined]])
    expect(rememberedWrites(held, { arrival: 3 })).toEqual([
      [ACCOUNT, undefined],
      [EMAIL, undefined],
      [SESSION, undefined],
    ])
  })

  it('D1: what meta holds and was not read is put right with the next write: nothing that counted as not there stays stored', () => {
    expect(rememberedWrites(meta({ arrival: 3, cursor: 40 }), { arrival: 3 })).toEqual([[CURSOR, undefined]])
    expect(rememberedWrites(meta({ arrival: '7', account: 7 }), { arrival: 0 })).toEqual([
      [ARRIVAL, 0],
      [ACCOUNT, undefined],
    ])
    expect(rememberedWrites(meta({ arrival: 3, account: 'anna', session: 'ended', waiting: 'ben' }), { arrival: 3 })).toEqual([
      [ACCOUNT, undefined],
      [SESSION, undefined],
      [WAITING, undefined],
    ])
  })

  it('A10: a cursor that meta holds without an account never becomes the cursor of the account the device is connected to later', async () => {
    // No step of this app leaves such a cursor.
    await storeInMeta(CURSOR, 40)
    await startAgain()

    expect(await deviceStore().carryOut(connecting(BEN))).toBe('connected')

    expect(await stored()).toEqual({ arrival: 0, account: 'ben', cursor: undefined })
    expect(await deviceStore().carryOut(connection)).toEqual({ account: 'ben', email: 'ben@example.com', session: 'holds' })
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

    expect(await deviceStore().carryOut(connecting(ANNA))).toBe('connected')

    expect(await deviceStore().carryOut(connection)).toEqual(annas())
    expect(await allStored()).toEqual({ arrival: 0, account: 'anna', email: 'anna@example.com' })
    expect((await inIndexedDB()).records).toEqual([neverSent])
  })

  it('A7: the device is still connected to its account after a restart, and knows its address', async () => {
    await deviceStore().carryOut(connecting(ANNA))
    await deviceStore().carryOut(pulledUpTo(40))

    await startAgain()

    expect(await deviceStore().carryOut(connection)).toEqual(annas({ cursor: 40 }))
  })

  it.each<[string, Session]>([
    ['has ended', 'ended'],
    ['has ended, with another account waiting', { waiting: BEN }],
    ['is believed to hold and it has asked for the account to be deleted', 'asked'],
    ['holds as that request never arrived', 'missed'],
  ])('A8: that its session %s is still known after a restart', async (_, session) => {
    await deviceStore().carryOut(connecting(ANNA))
    await deviceStore().carryOut(withSession(session))

    await startAgain()

    expect(await deviceStore().carryOut(connection)).toEqual(annas({ session }))
  })

  it('A9: connecting to the account the device is connected to already resumes: nothing changes, and the cursor stays', async () => {
    await deviceStore().carryOut(connecting(ANNA))
    await deviceStore().carryOut(pulledUpTo(40))
    const before = await inIndexedDB()

    expect(await deviceStore().carryOut(connecting(ANNA))).toBe('resumed')

    expect(await inIndexedDB()).toEqual(before)
    expect(await deviceStore().carryOut(connection)).toEqual(annas({ cursor: 40 }))
  })

  it.each<[string, Session]>([
    ['had ended', 'ended'],
    ['had ended, with another account waiting', { waiting: BEN }],
  ])('A9: connecting to the account of a device whose session %s resumes: the session holds again, nobody waits, and every record and the cursor stay', async (_, session) => {
    await deviceStore().carryOut(connecting(ANNA))
    await deviceStore().carryOut(pulledUpTo(40))
    await deviceStore().carryOut(withSession(session))
    deviceStore().change(saving(KEY, { title: 'a' }, null, 1))
    await deviceStore().settled()

    expect(await deviceStore().carryOut(connecting(ANNA))).toBe('resumed')

    expect(await allStored()).toEqual({ arrival: 0, account: 'anna', email: 'anna@example.com', cursor: 40 })
    expect((await inIndexedDB()).records).toEqual([neverSent])
  })

  it('A10: connecting to another account while the device is connected to one changes nothing, and says that the device holds another account’s data', async () => {
    await deviceStore().carryOut(connecting(ANNA))
    await deviceStore().carryOut(pulledUpTo(40))
    deviceStore().change(saving(KEY, { title: 'a' }, null, 1))
    await deviceStore().settled()
    const before = await inIndexedDB()

    expect(await deviceStore().carryOut(connecting(BEN))).toBe('holds-another')

    expect(await inIndexedDB()).toEqual(before)
    expect(await deviceStore().carryOut(connection)).toEqual(annas({ cursor: 40 }))
  })

  it('A8: a device whose session has ended is still connected to its account: another account cannot be connected, and nothing changes', async () => {
    await deviceStore().carryOut(connecting(ANNA))
    await deviceStore().carryOut(withSession('ended'))
    const before = await inIndexedDB()

    expect(await deviceStore().carryOut(connecting(BEN))).toBe('holds-another')

    expect(await inIndexedDB()).toEqual(before)
  })

  it.each(fromAnAccount)('A10: a device that names no account and yet holds %s cannot be connected: what it holds came from an account, and has to be removed first', async (_, record) => {
    // No step of this app leaves such a device. One that is found like this shows what it holds and syncs with nobody.
    await storeAsItIs(record)
    await storeAsItIs({ ...neverSent, id: 'b' })
    await startAgain()
    const before = await inIndexedDB()

    expect(await deviceStore().carryOut(connecting(BEN))).toBe('holds-another')

    expect(await inIndexedDB()).toEqual(before)
    expect(deviceStore().records().size).toBe(2)
    expect(await deviceStore().carryOut(connection)).toBeUndefined()

    await deviceStore().carryOut(removingAccountData)
    expect(await deviceStore().carryOut(connecting(BEN))).toBe('connected')
    expect((await inIndexedDB()).records).toEqual([])
  })

  it('the step says what a device remembers afterwards, and touches no record', () => {
    const connected = { arrival: 7, connected: annas({ cursor: 40 }) }
    expect(connecting(ANNA)(device({ arrival: 7 }, neverSent))).toEqual({ changes: [], remembered: { arrival: 7, connected: annas() }, answer: 'connected' })
    expect(connecting(ANNA)(device(connected, neverSent))).toEqual({ changes: [], remembered: connected, answer: 'resumed' })
    expect(connecting(BEN)(device(connected))).toEqual({ changes: [], answer: 'holds-another' })
    for (const [, record] of fromAnAccount) expect(connecting(BEN)(device({ arrival: 7 }, neverSent, { ...record, id: 'b' }))).toEqual({ changes: [], answer: 'holds-another' })
    expect(connection(device(connected))).toEqual({ changes: [], answer: annas({ cursor: 40 }) })
  })

  it('a step on the records is a step on the device that remembers what it remembered', () => {
    const step = onRecords(saving({ kind: 'settings', id: 'user' }, { autofill: true }, null, 1))
    expect(step(device({ arrival: 7 }))).toEqual({ changes: [[{ kind: 'settings', id: 'user' }, expect.objectContaining({ state: 'unsent' })]], answer: undefined })
  })
})

describe('whether a device syncs with an account', () => {
  it.each<[string, Connected | undefined, string | undefined, unknown]>([
    ['a device that is connected to no account does not', undefined, undefined, 'not-connected'],
    ['a device that is connected to no account does not, whatever account is asked about', undefined, 'anna', 'not-connected'],
    ['a device that is connected to another account does not', annas(), 'ben', 'not-connected'],
    ['a device whose session is believed to hold does', annas({ cursor: 4 }), 'anna', annas({ cursor: 4 })],
    ['a device whose session is believed to hold does, with the account it is connected to', annas(), undefined, annas()],
    ['a device whose session has ended does not', annas({ session: 'ended' }), 'anna', 'session-ended'],
    ['a device whose session has ended does not, with the account it is connected to', annas({ session: 'ended' }), undefined, 'session-ended'],
    ['a device that has asked for its account to be deleted does: that is how it finds out what came of it', annas({ session: 'asked' }), 'anna', annas({ session: 'asked' })],
    ['a device whose request to delete the account never arrived does', annas({ session: 'missed' }), 'anna', annas({ session: 'missed' })],
    ['a device on which another account waits for the user’s answer does not', annas({ session: { waiting: BEN } }), 'anna', 'session-ended'],
    ['a device on which another account waits does not sync with that one either', annas({ session: { waiting: BEN } }), 'ben', 'not-connected'],
  ])('Y3: %s', (_, connected, account, standing) => {
    expect(account === undefined ? syncing(connected) : syncing(connected, account)).toEqual(standing)
  })
})

describe('removing an account’s data from the device', () => {
  /** A device that is connected to an account, has pulled, knows that its session has ended and that another account waits, and holds an exercise and the user settings. */
  async function connectedDevice() {
    await deviceStore().carryOut(connecting(ANNA))
    await deviceStore().carryOut(pulledUpTo(40))
    await deviceStore().carryOut(withSession({ waiting: BEN }))
    await deviceStore().carryOut(({ remembered }) => ({ changes: [], remembered: { ...remembered, arrival: 7 }, answer: undefined }))
    deviceStore().change(saving(KEY, { title: 'a' }, null, 1))
    deviceStore().change(saving({ kind: 'settings', id: 'user' }, { autofill: false, voices: 'separate' }, null, 1))
    await deviceStore().settled()
  }

  it('A14: every record, the user settings among them, the cursor and the remembered account with its address and its session go, in one step, and the device is connected to nobody', async () => {
    await connectedDevice()

    await deviceStore().carryOut(removingAccountData)

    expect(await inIndexedDB()).toEqual({ records: [], meta: new Map([[ARRIVAL, 7], [REMOVALS, 1]]) })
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
    const connected = { arrival: 7, connected: annas({ cursor: 40 }) }
    expect(removingAccountData(device(connected, neverSent))).toEqual({ clear: true, changes: [], remembered: { arrival: 7 }, answer: undefined })
    for (const [, record] of fromAnAccount) expect(removingAccountData(device({ arrival: 7 }, record))).toEqual({ clear: true, changes: [], remembered: { arrival: 7 }, answer: undefined })
    expect(removingAccountData(device({ arrival: 7 }, neverSent))).toEqual({ changes: [], answer: undefined })
  })
})

describe('how often everything was removed from the device', () => {
  /** What the app's tab and another one say, once both have caught up. */
  const counts = async (tab: Awaited<ReturnType<typeof otherTab>>) => {
    await tab.settled()
    await deviceStore().settled()
    return [deviceStore().removals(), tab.removals()]
  }

  it('A14: is one more after each time an account’s data was removed, in every tab, and is still known after a restart', async () => {
    await deviceStore().carryOut(connecting(ANNA))
    const tab = await otherTab()
    expect(await counts(tab)).toEqual([0, 0])

    await tab.carryOut(removingAccountData)
    expect(await counts(tab)).toEqual([1, 1])

    await deviceStore().carryOut(connecting(BEN))
    await deviceStore().carryOut(removingAccountData)
    expect(await counts(tab)).toEqual([2, 2])
    await startAgain()
    expect(deviceStore().removals()).toBe(2)
  })

  it('A17: is not changed by an account that is connected, forgotten, or not there to be removed', async () => {
    const tab = await otherTab()
    await deviceStore().carryOut(connecting(ANNA))
    for (const step of [forgettingAccount, removingAccountData]) await deviceStore().carryOut(step)
    expect(await counts(tab)).toEqual([0, 0])
    expect([...(await inIndexedDB()).meta.keys()]).toEqual([ARRIVAL])
  })
})

describe('forgetting the account', () => {
  const settings: DeviceRecord = { kind: 'settings', id: 'user', arrival: 2, state: 'synced', doc: { autofill: false, voices: 'separate' }, savedAt: 5, base: 4 }
  const keepRunning: DeviceRecord = { kind: 'routine-prefs', id: 'r', arrival: 3, state: 'unsent', doc: { keepRunning: false }, savedAt: 6, base: 3 }
  const deleted: DeviceRecord = { ...KEY, id: 'deleted', arrival: 4, state: 'unsent', doc: null, savedAt: 7, base: 3 }
  const swapped: DeviceRecord = { ...KEY, id: 'swapped', arrival: 5, state: 'swapped', account: { version: 6, doc: { title: 'shown' }, savedAt: 8 }, swap: { doc: { title: 'set aside' }, savedAt: 9 } }

  /** The app's device connected to Anna's account, with what it knows of its session, a cursor, and these records. */
  async function connectedDevice(session: Session = 'holds', ...records: DeviceRecord[]) {
    await deviceStore().carryOut(connecting(ANNA))
    await deviceStore().carryOut(pulledUpTo(40))
    await deviceStore().carryOut(withSession(session))
    await deviceStore().carryOut(({ remembered }) => ({ changes: records.map((record) => [record, record]), remembered: { ...remembered, arrival: 7 }, answer: undefined }))
  }

  it.each<[string, Session]>([
    ['is believed to hold', 'holds'],
    ['is believed to hold, having asked for the account to be deleted,', 'asked'],
    ['has ended', 'ended'],
    ['has ended, with another account waiting', { waiting: BEN }],
  ])('A17: a device whose session %s forgets the account with its address, its session and its cursor, and keeps every record as one that no account ever had', async (_, session) => {
    await connectedDevice(session, settings, keepRunning, deleted, swapped)

    await deviceStore().carryOut(forgettingAccount)

    const ofNobody = { state: 'unsent', base: null }
    expect(await inIndexedDB()).toEqual({
      records: [
        { ...KEY, id: 'swapped', arrival: 5, doc: { title: 'shown' }, savedAt: 8, ...ofNobody },
        { kind: 'routine-prefs', id: 'r', arrival: 3, doc: { keepRunning: false }, savedAt: 6, ...ofNobody },
        { kind: 'settings', id: 'user', arrival: 2, doc: { autofill: false, voices: 'separate' }, savedAt: 5, ...ofNobody },
      ],
      meta: new Map([[ARRIVAL, 7]]),
    })
    expect(deviceStore().connected()).toBeUndefined()
  })

  it('A17: every other open tab learns of it like of any change', async () => {
    await connectedDevice('holds', swapped)
    const tab = await otherTab()

    await deviceStore().carryOut(forgettingAccount)
    await tab.settled()

    expect(tab.connected()).toBeUndefined()
    expect(tab.records()).toEqual(deviceStore().records())
  })

  it('A17: forgetting twice is forgetting once, and what is made in between stays', async () => {
    await connectedDevice('holds', swapped)
    await deviceStore().carryOut(forgettingAccount)
    deviceStore().change(saving(KEY, { title: 'made since' }, null, 10))
    await deviceStore().settled()
    const once = await inIndexedDB()

    await deviceStore().carryOut(forgettingAccount)

    expect(await inIndexedDB()).toEqual(once)
    expect(once.records).toHaveLength(2)
  })

  it('A17: a device that is connected to no account has none to forget: nothing changes', () => {
    for (const record of [neverSent, ...fromAnAccount.map(([, held]) => held)]) expect(forgettingAccount(device({ arrival: 7 }, record))).toEqual({ changes: [], answer: undefined })
  })

  it('D10: a record that this version of the app cannot read stays stored as it is: what it holds of the account cannot be told', async () => {
    const newer = { kind: 'exercise', id: 'newer', arrival: 4, state: 'from-a-newer-version' }
    await connectedDevice()
    await storeAsItIs(newer)

    await deviceStore().carryOut(forgettingAccount)

    expect(await inIndexedDB()).toEqual({ records: [newer], meta: new Map([[ARRIVAL, 7]]) })
  })
})
