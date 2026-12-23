import { describe, expect, it } from 'vitest'
import { type Account, type Connected, connecting, connection, type Device, type DeviceStep, type Session } from '../../store/device'
import { deviceStore } from '../../store/deviceStore'
import { type Held, nameOf, saving } from '../../store/held'
import type { DeviceRecord, RecordKey } from '../../store/record'
import { withSession } from '../../test/sync'
import { inIndexedDB, otherTab, storeAsItIs, startAgain } from '../../test/tabs'
import { askingToDelete, type Decision, decide, declining, hearing, lettingBe, type Removal, removingData, type Said, signingOut, takingOver } from '../decision'

// What a device makes of what the server says about its session: one table, and the steps that carry it out.

const ANNA: Account = { id: 'anna', email: 'anna@example.com' }
const BEN: Account = { id: 'ben', email: 'ben@example.com' }
/** The account that Anna's address has once hers was deleted and she signed in again: another one (rule S16). */
const ANNA_AGAIN: Account = { id: 'anna-2', email: 'anna@example.com' }
const CARL: Account = { id: 'carl', email: 'carl@example.com' }
const annas = (session: Session = 'holds', more: Partial<Connected> = {}): Connected => ({ account: 'anna', email: 'anna@example.com', session, ...more })
const signedInAs = (account: Account): Said => ({ account })

describe('what to do with what the server says about the session', () => {
  it.each<[rule: string, remembers: string, connected: Connected | undefined, says: string, said: Said, decision: Decision]>([
    ['A2', 'is connected to no account', undefined, 'that an account is signed in', signedInAs(ANNA), 'connect'],
    ['S4', 'is connected to no account', undefined, 'that there is no session', 'no-session', 'nothing'],
    ['A19', 'is connected to no account', undefined, 'that the account was deleted', 'deleted', 'nothing'],
    ['A19', 'is connected to no account', undefined, 'that the account was not deleted', 'not-deleted', 'nothing'],
    ['A8', 'is connected to no account', undefined, 'nothing', 'no-answer', 'nothing'],
    ['A9', 'believes its session to hold', annas(), 'that its account is signed in', signedInAs(ANNA), 'resume'],
    ['A10', 'believes its session to hold', annas(), 'that another account is signed in', signedInAs(BEN), 'ask'],
    ['A18', 'believes its session to hold', annas(), 'that its address is signed in as another account', signedInAs(ANNA_AGAIN), 'renew'],
    ['A8', 'believes its session to hold', annas(), 'that there is no session', 'no-session', 'end'],
    ['A17', 'believes its session to hold', annas(), 'that the account was deleted', 'deleted', 'forget'],
    ['A16', 'believes its session to hold', annas(), 'that the account was not deleted', 'not-deleted', 'nothing'],
    ['A8', 'believes its session to hold', annas(), 'nothing', 'no-answer', 'nothing'],
    ['A19', 'has asked for its account to be deleted', annas('asked'), 'that its account is signed in', signedInAs(ANNA), 'miss'],
    ['A18', 'has asked for its account to be deleted', annas('asked'), 'that its address is signed in as another account', signedInAs(ANNA_AGAIN), 'renew'],
    ['A10', 'has asked for its account to be deleted', annas('asked'), 'that another account is signed in', signedInAs(BEN), 'ask'],
    ['A19', 'has asked for its account to be deleted', annas('asked'), 'that there is no session', 'no-session', 'forget'],
    ['A17', 'has asked for its account to be deleted', annas('asked'), 'that the account was deleted', 'deleted', 'forget'],
    ['A16', 'has asked for its account to be deleted', annas('asked'), 'that the account was not deleted', 'not-deleted', 'keep'],
    ['A19', 'has asked for its account to be deleted', annas('asked'), 'nothing', 'no-answer', 'nothing'],
    ['A9', 'knows that its request to delete the account never arrived', annas('missed'), 'that its account is signed in', signedInAs(ANNA), 'resume'],
    ['A18', 'knows that its request to delete the account never arrived', annas('missed'), 'that its address is signed in as another account', signedInAs(ANNA_AGAIN), 'renew'],
    ['A10', 'knows that its request to delete the account never arrived', annas('missed'), 'that another account is signed in', signedInAs(BEN), 'ask'],
    ['A8', 'knows that its request to delete the account never arrived', annas('missed'), 'that there is no session', 'no-session', 'end'],
    ['A17', 'knows that its request to delete the account never arrived', annas('missed'), 'that the account was deleted', 'deleted', 'forget'],
    ['A16', 'knows that its request to delete the account never arrived', annas('missed'), 'that the account was not deleted', 'not-deleted', 'nothing'],
    ['A8', 'knows that its request to delete the account never arrived', annas('missed'), 'nothing', 'no-answer', 'nothing'],
    ['A9', 'knows that its session has ended', annas('ended'), 'that its account is signed in', signedInAs(ANNA), 'resume'],
    ['A10', 'knows that its session has ended', annas('ended'), 'that another account is signed in', signedInAs(BEN), 'ask'],
    ['A18', 'knows that its session has ended', annas('ended'), 'that its address is signed in as another account', signedInAs(ANNA_AGAIN), 'renew'],
    ['A8', 'knows that its session has ended', annas('ended'), 'that there is no session', 'no-session', 'nothing'],
    ['A17', 'knows that its session has ended', annas('ended'), 'that the account was deleted', 'deleted', 'forget'],
    ['A16', 'knows that its session has ended', annas('ended'), 'that the account was not deleted', 'not-deleted', 'nothing'],
    ['A8', 'knows that its session has ended', annas('ended'), 'nothing', 'no-answer', 'nothing'],
    ['A9', 'has another account waiting', annas({ waiting: BEN }), 'that its own account is signed in', signedInAs(ANNA), 'resume'],
    ['A10', 'has another account waiting', annas({ waiting: BEN }), 'that the account that waits is signed in', signedInAs(BEN), 'ask'],
    ['A10', 'has another account waiting', annas({ waiting: BEN }), 'that a third account is signed in', signedInAs(CARL), 'ask'],
    ['A18', 'has another account waiting', annas({ waiting: BEN }), 'that its address is signed in as another account', signedInAs(ANNA_AGAIN), 'renew'],
    ['A10', 'has another account waiting', annas({ waiting: BEN }), 'that there is no session', 'no-session', 'withdraw'],
    ['A17', 'has another account waiting', annas({ waiting: BEN }), 'that the account was deleted', 'deleted', 'forget'],
    ['A16', 'has another account waiting', annas({ waiting: BEN }), 'that the account was not deleted', 'not-deleted', 'nothing'],
    ['A8', 'has another account waiting', annas({ waiting: BEN }), 'nothing', 'no-answer', 'nothing'],
    ['A19', 'is connected to no account', undefined, 'that there is no session to delete the account with', 'no-session-to-delete', 'nothing'],
    ['A19', 'believes its session to hold', annas(), 'that there is no session to delete the account with', 'no-session-to-delete', 'end-undeleted'],
    ['A19', 'has asked for its account to be deleted', annas('asked'), 'that there is no session to delete the account with', 'no-session-to-delete', 'end-undeleted'],
    ['A19', 'knows that its request to delete the account never arrived', annas('missed'), 'that there is no session to delete the account with', 'no-session-to-delete', 'end-undeleted'],
    ['A19', 'knows that its session has ended', annas('ended'), 'that there is no session to delete the account with', 'no-session-to-delete', 'end-undeleted'],
    ['A19', 'has another account waiting', annas({ waiting: BEN }), 'that there is no session to delete the account with', 'no-session-to-delete', 'end-undeleted'],
    ['A9', 'knows that its account was not deleted because its session had ended', annas('ended-undeleted'), 'that its account is signed in', signedInAs(ANNA), 'resume'],
    ['A18', 'knows that its account was not deleted because its session had ended', annas('ended-undeleted'), 'that its address is signed in as another account', signedInAs(ANNA_AGAIN), 'renew'],
    ['A10', 'knows that its account was not deleted because its session had ended', annas('ended-undeleted'), 'that another account is signed in', signedInAs(BEN), 'ask'],
    ['A8', 'knows that its account was not deleted because its session had ended', annas('ended-undeleted'), 'that there is no session', 'no-session', 'nothing'],
    ['A17', 'knows that its account was not deleted because its session had ended', annas('ended-undeleted'), 'that the account was deleted', 'deleted', 'forget'],
    ['A16', 'knows that its account was not deleted because its session had ended', annas('ended-undeleted'), 'that the account was not deleted', 'not-deleted', 'nothing'],
    ['A19', 'knows that its account was not deleted because its session had ended', annas('ended-undeleted'), 'that there is no session to delete the account with', 'no-session-to-delete', 'end-undeleted'],
    ['A8', 'knows that its account was not deleted because its session had ended', annas('ended-undeleted'), 'nothing', 'no-answer', 'nothing'],
  ])('%s: a device that %s, told %5$s: %6$s', (_rule, _remembers, connected, _says, said, decision) => {
    expect(decide(connected, said)).toBe(decision)
  })

  it('A10: an account with the device’s id is its account whatever its address, and one with its address and another id is the one that came after it', () => {
    expect(decide(annas('ended'), signedInAs({ id: 'anna', email: 'renamed@example.com' }))).toBe('resume')
    expect(decide(annas('ended'), signedInAs(ANNA_AGAIN))).toBe('renew')
  })
})

// Records of one exercise as a device can hold them.
const exercise = (id: string): RecordKey => ({ kind: 'exercise', id })
const madeHere = (key: RecordKey): DeviceRecord => ({ ...key, arrival: 0, state: 'unsent', doc: { title: key.id }, savedAt: 1, base: null })
const holding = (...records: DeviceRecord[]): Held => new Map(records.map((record) => [nameOf(record), record]))
const device = (connected: Connected | undefined, ...records: DeviceRecord[]): Device => ({ held: holding(...records), remembered: { arrival: 7, ...(connected && { connected }) }, removals: 0, unreadable: new Set() })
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

describe('an account that is gone', () => {
  const synced: DeviceRecord = { ...exercise('synced'), arrival: 3, state: 'synced', doc: { title: 'synced' }, savedAt: 2, base: 8 }
  const theirs = (key: RecordKey): DeviceRecord => ({ ...key, arrival: 3, state: 'synced', doc: { of: key.id }, savedAt: 2, base: 8 })
  const deleted: DeviceRecord = { ...exercise('deleted'), arrival: 3, state: 'unsent', doc: null, savedAt: 2, base: 8 }

  it.each<[string, Session, Said]>([
    ['A17: once the server says that the account was deleted', 'asked', 'deleted'],
    ['A19: when there is no session after the device has asked for the account to be deleted', 'asked', 'no-session'],
  ])('%s, the device forgets it and keeps what it holds, and whoever hears it later does nothing', async (_, session, said) => {
    await annasDevice(session)
    await storeAsItIs(synced)
    const tab = await otherTab()

    expect(await tab.carryOut(hearing(said, 'anna'))).toEqual({ did: 'forget' })
    expect(await hear(said, 'anna')).toEqual({ did: 'nothing' })
    expect(await hear('no-session', 'anna')).toEqual({ did: 'nothing' })

    expect(await connectedNow()).toBeUndefined()
    expect((await inIndexedDB()).records).toEqual([madeHere(exercise('a')), { ...exercise('synced'), arrival: 3, state: 'unsent', doc: { title: 'synced' }, savedAt: 2, base: null }])
  })

  it.each<[string, Session]>([
    ['knows that its session has ended', 'ended'],
    ['believes its session to hold', 'holds'],
  ])('A18: a device that %s and is told that its address is signed in as another account forgets its account, is connected to the other, and asks nothing: what it holds was made without that account', async (_, session) => {
    await annasDevice(session)
    for (const record of [synced, deleted, theirs({ kind: 'routine', id: 'r' }), theirs({ kind: 'settings', id: 'user' })]) await storeAsItIs(record)

    expect(await hear(signedInAs(ANNA_AGAIN))).toEqual({ did: 'connect', made: [exercise('a'), exercise('synced'), { kind: 'routine', id: 'r' }] })

    expect(await inIndexedDB()).toEqual({
      records: [
        madeHere(exercise('a')),
        { ...exercise('synced'), arrival: 3, state: 'unsent', doc: { title: 'synced' }, savedAt: 2, base: null },
        { kind: 'routine', id: 'r', arrival: 3, state: 'unsent', doc: { of: 'r' }, savedAt: 2, base: null },
        { kind: 'settings', id: 'user', arrival: 3, state: 'unsent', doc: { of: 'user' }, savedAt: 2, base: null },
      ],
      meta: new Map<string, unknown>([['arrival', 0], ['account', 'anna-2'], ['email', 'anna@example.com']]),
    })
  })
})

describe('asking for the account to be deleted', () => {
  it('A19: is remembered with the account, and changes nothing else', async () => {
    await annasDevice()
    const { records } = await inIndexedDB()

    expect(await deviceStore().carryOut(askingToDelete('anna', 0))).toBe('asked')

    expect(await connectedNow()).toEqual(annas('asked', { cursor: 40 }))
    expect((await inIndexedDB()).records).toEqual(records)
  })

  it.each<[string, Session | undefined, string]>([
    ['is connected to no account', undefined, 'anna'],
    ['is connected to another account', 'holds', 'ben'],
    ['knows that its session has ended', 'ended', 'anna'],
    ['has another account waiting', { waiting: BEN }, 'anna'],
  ])('A19: a device that %s cannot ask: nothing changes', async (_, session, account) => {
    if (session) await annasDevice(session)
    const before = await inIndexedDB()

    expect(await deviceStore().carryOut(askingToDelete(account, 0))).toBe('cannot')

    expect(await inIndexedDB()).toEqual(before)
  })

  it('A15: a device with more swaps to discard than the user was told of does not ask: nothing changes until the user has been told', async () => {
    await annasDevice()
    await storeAsItIs({ ...exercise('s'), arrival: 3, state: 'swapped', account: { version: 9, doc: { title: 'account' }, savedAt: 2 }, swap: { doc: { title: 'swap' }, savedAt: 3 } })
    const before = await inIndexedDB()

    expect(await deviceStore().carryOut(askingToDelete('anna', 0))).toBe('more')
    expect(await inIndexedDB()).toEqual(before)

    expect(await deviceStore().carryOut(askingToDelete('anna', 1))).toBe('asked')
  })

  it('A19: a device that has asked and is told that its session holds counts as having asked no longer, and remembers that the request never arrived', async () => {
    await annasDevice('asked')
    expect(await hear(signedInAs(ANNA), 'anna')).toEqual({ did: 'miss' })
    expect(await connectedNow()).toEqual(annas('missed', { cursor: 40 }))
  })

  it.each<[string, Session]>([
    ['believes its session to hold', 'holds'],
    ['knows that an earlier request never arrived', 'missed'],
    ['had asked before and does not know what came of it', 'asked'],
  ])('A19: the step that remembers it says whether an earlier request can have deleted the account: a device that %s', async (_, session) => {
    await annasDevice(session)
    expect(await deviceStore().carryOut(askingToDelete('anna', 0))).toBe(session === 'asked' ? 'asked-again' : 'asked')
    expect(await connectedNow()).toEqual(annas('asked', { cursor: 40 }))
  })

  it('A19: a device that asks for the first time and has no session keeps everything, version numbers and cursor too: its session has ended, and the account was not deleted', async () => {
    await annasDevice('asked')
    await storeAsItIs({ ...exercise('synced'), arrival: 3, state: 'synced', doc: { title: 'synced' }, savedAt: 2, base: 8 })
    const { records } = await inIndexedDB()

    expect(await hear('no-session-to-delete', 'anna')).toEqual({ did: 'end-undeleted' })
    expect(await hear('no-session', 'anna')).toEqual({ did: 'nothing' })

    expect(await connectedNow()).toEqual(annas('ended-undeleted', { cursor: 40 }))
    expect((await inIndexedDB()).records).toEqual(records)
  })

  it('A16: a device whose request was refused counts as having asked no longer: its session holds, and there is nothing to say of a request that never arrived', async () => {
    await annasDevice('asked')
    expect(await hear('not-deleted', 'anna')).toEqual({ did: 'keep' })
    expect(await connectedNow()).toEqual(annas('holds', { cursor: 40 }))
  })

  it('A19: once the user lets the account be, nothing is left to say of the request that never arrived', async () => {
    await annasDevice('missed')
    await deviceStore().carryOut(lettingBe)
    expect(await connectedNow()).toEqual(annas('holds', { cursor: 40 }))
  })

  it.each<[string, Session]>([
    ['has asked and does not know what came of it', 'asked'],
    ['knows that its session has ended', 'ended'],
  ])('A19: letting the account be changes nothing on a device that %s', async (_, session) => {
    await annasDevice(session)
    await deviceStore().carryOut(lettingBe)
    expect(await connectedNow()).toEqual(annas(session, { cursor: 40 }))
  })

  it('A19: on a device that has forgotten the account by then there is nothing to let be', async () => {
    await deviceStore().carryOut(lettingBe)
    expect(await connectedNow()).toBeUndefined()
  })
})

describe('the user’s answer to the account that waits', () => {
  it('A10: confirming removes the earlier account’s data, every record and the cursor, and connects the device to the account that waited, in one step', async () => {
    await annasDevice({ waiting: BEN })
    await storeAsItIs({ kind: 'exercise', id: 'newer', arrival: 4, state: 'from-a-newer-version' })

    expect(await deviceStore().carryOut(takingOver(1))).toBe('removed')

    expect(await inIndexedDB()).toEqual({ records: [], meta: new Map<string, unknown>([['arrival', 0], ['account', 'ben'], ['email', 'ben@example.com'], ['removals', 1]]) })
    expect(await connectedNow()).toEqual({ account: 'ben', email: 'ben@example.com', session: 'holds' })
  })

  it('A14: every other open tab learns that the earlier account’s data is gone', async () => {
    await annasDevice({ waiting: BEN })
    const tab = await otherTab()
    expect(tab.records().size).toBe(1)

    await deviceStore().carryOut(takingOver(1))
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

    expect(await deviceStore().carryOut(takingOver(1))).toBe('nothing')
    expect(await deviceStore().carryOut(declining)).toBeUndefined()

    expect(await inIndexedDB()).toEqual(before)
  })

  it('A10: an answer that is given twice does nothing the second time', async () => {
    await annasDevice({ waiting: BEN })
    await deviceStore().carryOut(withSession({ waiting: BEN }))

    expect(await deviceStore().carryOut(takingOver(1))).toBe('removed')
    deviceStore().change(saving(exercise('made-as-ben'), { title: 'b' }, null, 1))
    await deviceStore().settled()
    expect(await deviceStore().carryOut(takingOver(1))).toBe('nothing')

    expect((await inIndexedDB()).records).toHaveLength(1)
  })
})

describe('removing an account’s data that the user was warned about', () => {
  // The device holds one exercise that was never sent.
  it.each<[string, Session, typeof removingData]>([
    ['signing out', 'holds', signingOut],
    ['removing it from the device', 'ended', removingData],
  ])('A14: %s removes everything when no more is lost than the user was told', async (_, session, step) => {
    await annasDevice(session)
    expect(await deviceStore().carryOut(step(1))).toBe('removed')
    expect(await inIndexedDB()).toEqual({ records: [], meta: new Map([['arrival', 0], ['removals', 1]]) })
    expect(await deviceStore().carryOut(step(0))).toBe('nothing')
  })

  it.each<Session>(['holds', 'asked', 'missed'])('A13: signing out removes nothing when more would be lost: the server has ended the session, which is all that changes (%s)', async (session) => {
    await annasDevice(session)
    const { records } = await inIndexedDB()

    expect(await deviceStore().carryOut(signingOut(0))).toBe('more')

    expect((await inIndexedDB()).records).toEqual(records)
    expect(await connectedNow()).toEqual(annas('ended', { cursor: 40 }))
  })

  it.each<[string, Session, () => DeviceStep<Removal>]>([
    ['P5: removing it from the device', 'ended', () => removingData(0)],
    ['P5: removing it from a device that is signed in again by then', 'holds', () => removingData(0)],
    ['A10: letting another account take the device over', { waiting: BEN }, () => takingOver(0)],
  ])('%s changes nothing when more would be lost than the user was told', async (_, session, step) => {
    await annasDevice(session)
    const before = await inIndexedDB()
    expect(await deviceStore().carryOut(step())).toBe('more')
    expect(await inIndexedDB()).toEqual(before)
  })

  it('A13: swaps count, and what is no exercise and no routine does not', async () => {
    await annasDevice('ended')
    await storeAsItIs({ kind: 'settings', id: 'user', arrival: 3, state: 'unsent', doc: { autofill: false, voices: 'separate' }, savedAt: 1, base: null })
    await storeAsItIs({ ...exercise('s'), arrival: 3, state: 'swapped', account: null, swap: { doc: { title: 'swap' }, savedAt: 3 } })
    expect(await deviceStore().carryOut(removingData(1))).toBe('more')
    expect(await deviceStore().carryOut(removingData(2))).toBe('removed')
  })
})
