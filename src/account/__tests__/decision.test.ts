import { describe, expect, it } from 'vitest'
import { type Account, type Connected, connecting, connection, type Device, type Session } from '../../store/device'
import { deviceStore } from '../../store/deviceStore'
import { type Held, nameOf, saving } from '../../store/held'
import type { DeviceRecord, RecordKey } from '../../store/record'
import { withSession } from '../../test/sync'
import { inIndexedDB, otherTab, storeAsItIs, startAgain } from '../../test/tabs'
import { type Decision, decide, declining, hearing, type Said, takingOver } from '../decision'

// What a device makes of what the server says about its session: one table, and the steps that carry it out.

const ANNA: Account = { id: 'anna', email: 'anna@example.com' }
const BEN: Account = { id: 'ben', email: 'ben@example.com' }
const CARL: Account = { id: 'carl', email: 'carl@example.com' }
const annas = (session: Session = 'holds', more: Partial<Connected> = {}): Connected => ({ account: 'anna', email: 'anna@example.com', session, ...more })
const signedInAs = (account: Account): Said => ({ account })

describe('what to do with what the server says about the session', () => {
  it.each<[rule: string, remembers: string, connected: Connected | undefined, says: string, said: Said, decision: Decision]>([
    ['A2', 'is connected to no account', undefined, 'that an account is signed in', signedInAs(ANNA), 'connect'],
    ['S4', 'is connected to no account', undefined, 'that there is no session', 'no-session', 'nothing'],
    ['A8', 'is connected to no account', undefined, 'nothing', 'no-answer', 'nothing'],
    ['A9', 'believes its session to hold', annas(), 'that its account is signed in', signedInAs(ANNA), 'resume'],
    ['A10', 'believes its session to hold', annas(), 'that another account is signed in', signedInAs(BEN), 'ask'],
    ['A8', 'believes its session to hold', annas(), 'that there is no session', 'no-session', 'end'],
    ['A8', 'believes its session to hold', annas(), 'nothing', 'no-answer', 'nothing'],
    ['A9', 'knows that its session has ended', annas('ended'), 'that its account is signed in', signedInAs(ANNA), 'resume'],
    ['A10', 'knows that its session has ended', annas('ended'), 'that another account is signed in', signedInAs(BEN), 'ask'],
    ['A8', 'knows that its session has ended', annas('ended'), 'that there is no session', 'no-session', 'nothing'],
    ['A8', 'knows that its session has ended', annas('ended'), 'nothing', 'no-answer', 'nothing'],
    ['A9', 'has another account waiting', annas({ waiting: BEN }), 'that its own account is signed in', signedInAs(ANNA), 'resume'],
    ['A10', 'has another account waiting', annas({ waiting: BEN }), 'that the account that waits is signed in', signedInAs(BEN), 'ask'],
    ['A10', 'has another account waiting', annas({ waiting: BEN }), 'that a third account is signed in', signedInAs(CARL), 'ask'],
    ['A10', 'has another account waiting', annas({ waiting: BEN }), 'that there is no session', 'no-session', 'withdraw'],
    ['A8', 'has another account waiting', annas({ waiting: BEN }), 'nothing', 'no-answer', 'nothing'],
  ])('%s: a device that %s, told %5$s: %6$s', (_rule, _remembers, connected, _says, said, decision) => {
    expect(decide(connected, said)).toBe(decision)
  })

  it('A10: the address plays no part: an account with the device’s address and another id is another account', () => {
    expect(decide(annas('ended'), signedInAs({ id: 'anna-2', email: 'anna@example.com' }))).toBe('ask')
    expect(decide(annas('ended'), signedInAs({ id: 'anna', email: 'renamed@example.com' }))).toBe('resume')
  })
})

// Records of one exercise as a device can hold them.
const exercise = (id: string): RecordKey => ({ kind: 'exercise', id })
const madeHere = (key: RecordKey): DeviceRecord => ({ ...key, arrival: 0, state: 'unsent', doc: { title: key.id }, savedAt: 1, base: null })
const holding = (...records: DeviceRecord[]): Held => new Map(records.map((record) => [nameOf(record), record]))
const device = (connected: Connected | undefined, ...records: DeviceRecord[]): Device => ({ held: holding(...records), remembered: { arrival: 7, ...(connected && { connected }) }, unreadable: new Set() })
const connectedNow = () => deviceStore().carryOut(connection)
const hear = (said: Said, about?: string) => deviceStore().carryOut(hearing(said, about))
/** The app's device connected to Anna's account, with what it knows of its session, a cursor and an unsent exercise. */
async function annasDevice(session: Session = 'holds') {
  await deviceStore().carryOut(connecting(ANNA))
  await deviceStore().carryOut(({ remembered }) => ({ changes: [], remembered: { ...remembered, connected: annas(session, { cursor: 40 }) }, answer: undefined }))
  deviceStore().change(saving(exercise('a'), { title: 'a' }, null, 1))
  await deviceStore().settled()
}

describe('carrying out what the server says', () => {
  it('A2: a device that holds nothing of an account is connected to the account that is signed in, and says what it made without one', async () => {
    deviceStore().change(saving(exercise('b'), { title: 'b' }, null, 1))
    deviceStore().change(saving({ kind: 'routine', id: 'r' }, { name: 'r' }, null, 1))
    deviceStore().change(saving({ kind: 'settings', id: 'user' }, { autofill: false }, null, 1))
    deviceStore().change(saving({ kind: 'routine-prefs', id: 'r' }, { keepRunning: false }, null, 1))

    expect(await hear(signedInAs(ANNA))).toEqual({ did: 'connect', made: [exercise('b'), { kind: 'routine', id: 'r' }] })

    expect(await connectedNow()).toEqual(annas())
    expect((await inIndexedDB()).records).toHaveLength(4)
  })

  it('A11: what a device made without an account is its exercises and routines: neither the settings, nor Keep running', () => {
    const records = [madeHere(exercise('a')), madeHere({ kind: 'routine', id: 'r' }), madeHere({ kind: 'settings', id: 'user' }), madeHere({ kind: 'routine-prefs', id: 'r' })]
    expect(hearing(signedInAs(ANNA))(device(undefined, ...records)).answer).toEqual({ did: 'connect', made: [exercise('a'), { kind: 'routine', id: 'r' }] })
  })

  it('A9: a device whose session had ended resumes when its own account is signed in: the session holds again and nothing else changes', async () => {
    await annasDevice('ended')
    const { records } = await inIndexedDB()

    expect(await hear(signedInAs(ANNA))).toEqual({ did: 'resume' })

    expect(await connectedNow()).toEqual(annas('holds', { cursor: 40 }))
    expect((await inIndexedDB()).records).toEqual(records)
  })

  it.each<[string, Session]>([
    ['whose session had ended', 'ended'],
    ['whose session it believed to hold', 'holds'],
  ])('A10: on a device %s, another account that is signed in waits for the user’s answer: nothing is removed, and the device stays connected to its account', async (_, session) => {
    await annasDevice(session)
    const { records } = await inIndexedDB()

    expect(await hear(signedInAs(BEN))).toEqual({ did: 'ask' })

    expect(await connectedNow()).toEqual(annas({ waiting: BEN }, { cursor: 40 }))
    expect((await inIndexedDB()).records).toEqual(records)
  })

  it('A8: a device that is told that there is no session knows from then on that its session has ended, and keeps everything', async () => {
    await annasDevice()
    const { records } = await inIndexedDB()

    expect(await hear('no-session')).toEqual({ did: 'end' })

    expect(await connectedNow()).toEqual(annas('ended', { cursor: 40 }))
    expect((await inIndexedDB()).records).toEqual(records)
  })

  it('A8: the end of a session is learned once: told again, the device does nothing, and neither does another tab that is told', async () => {
    await annasDevice()
    const tab = await otherTab()

    expect(await hear('no-session')).toEqual({ did: 'end' })
    expect(await hear('no-session')).toEqual({ did: 'nothing' })
    expect(await tab.carryOut(hearing('no-session'))).toEqual({ did: 'nothing' })
  })

  it('A8: no answer changes nothing', async () => {
    await annasDevice()
    const before = await inIndexedDB()

    expect(await hear('no-answer')).toEqual({ did: 'nothing' })

    expect(await inIndexedDB()).toEqual(before)
  })

  it('A10: when the account that waited has no session any more, nobody waits: the device is as it was, its session ended', async () => {
    await annasDevice({ waiting: BEN })

    expect(await hear('no-session')).toEqual({ did: 'withdraw' })

    expect(await connectedNow()).toEqual(annas('ended', { cursor: 40 }))
  })

  it('A8: what the server said in answer to a request for one account does nothing on a device that is connected to another by then', async () => {
    await annasDevice()
    const before = await inIndexedDB()

    expect(await hear('no-session', 'ben')).toEqual({ did: 'nothing' })
    expect(await inIndexedDB()).toEqual(before)
    expect(await hear('no-session', 'anna')).toEqual({ did: 'end' })
  })

  it('A8: what the server said in answer to a request for an account does nothing on a device that is connected to none by then', async () => {
    expect(await hear(signedInAs(ANNA), 'anna')).toEqual({ did: 'nothing' })
    expect(await connectedNow()).toBeUndefined()
  })

  it('A10: a device that names no account and yet holds a record of one is not connected: it is refused, and nothing changes', async () => {
    // No step of this app leaves such a device.
    await storeAsItIs({ ...exercise('a'), arrival: 1, state: 'synced', doc: { title: 'a' }, savedAt: 1, base: 3 })
    await startAgain()
    const before = await inIndexedDB()

    expect(await hear(signedInAs(BEN))).toEqual({ did: 'refused' })

    expect(await inIndexedDB()).toEqual(before)
  })
})

describe('the user’s answer to the account that waits', () => {
  it('A10: confirming removes the earlier account’s data, every record and the cursor, and connects the device to the account that waited, in one step', async () => {
    await annasDevice({ waiting: BEN })
    await storeAsItIs({ kind: 'exercise', id: 'newer', arrival: 4, state: 'from-a-newer-version' })

    expect(await deviceStore().carryOut(takingOver)).toEqual(BEN)

    expect(await inIndexedDB()).toEqual({ records: [], meta: new Map<string, unknown>([['arrival', 0], ['account', 'ben'], ['email', 'ben@example.com']]) })
    expect(await connectedNow()).toEqual({ account: 'ben', email: 'ben@example.com', session: 'holds' })
  })

  it('A14: every other open tab learns that the earlier account’s data is gone', async () => {
    await annasDevice({ waiting: BEN })
    const tab = await otherTab()
    expect(tab.records().size).toBe(1)

    await deviceStore().carryOut(takingOver)
    await tab.settled()

    expect(tab.records().size).toBe(0)
  })

  it('A10: cancelling leaves the device as it was: connected to its account, its session ended, every record and the cursor there', async () => {
    await annasDevice({ waiting: BEN })
    const { records } = await inIndexedDB()

    expect(await deviceStore().carryOut(declining)).toEqual(BEN)

    expect(await connectedNow()).toEqual(annas('ended', { cursor: 40 }))
    expect((await inIndexedDB()).records).toEqual(records)
  })

  it.each<[string, Session | undefined]>([
    ['is connected to no account', undefined],
    ['believes its session to hold', 'holds'],
    ['knows that its session has ended', 'ended'],
  ])('A10: on a device that %s nobody waits: neither answer does anything', async (_, session) => {
    if (session) await annasDevice(session)
    const before = await inIndexedDB()

    expect(await deviceStore().carryOut(takingOver)).toBeUndefined()
    expect(await deviceStore().carryOut(declining)).toBeUndefined()

    expect(await inIndexedDB()).toEqual(before)
  })

  it('A10: an answer that is given twice does nothing the second time', async () => {
    await annasDevice({ waiting: BEN })
    await deviceStore().carryOut(withSession({ waiting: BEN }))

    expect(await deviceStore().carryOut(takingOver)).toEqual(BEN)
    deviceStore().change(saving(exercise('made-as-ben'), { title: 'b' }, null, 1))
    await deviceStore().settled()
    expect(await deviceStore().carryOut(takingOver)).toBeUndefined()

    expect((await inIndexedDB()).records).toHaveLength(1)
  })
})
