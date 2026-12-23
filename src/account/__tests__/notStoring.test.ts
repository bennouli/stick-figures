import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Session } from '../../store/device'
import { deviceStore } from '../../store/deviceStore'
import { type AppsDevice, connectedNow, saveOwn, signedInAs, visiting } from '../../test/account'
import { breakableConnection, newerVersion, recordsIn } from '../../test/connection'
import { withSession } from '../../test/sync'
import { inIndexedDB, startAgain } from '../../test/tabs'
import { deleteAccount, removeFromDevice, requestCode, signIn, signOut, takeOver, turnAway } from '../account'

// What the account's functions do on a device that can store nothing now, whoever calls them: the page
// offers most of them no more by then. They find that out before they ask the server, so that the server
// does nothing that the device could not follow (rules A14 and D8).

afterEach(() => vi.restoreAllMocks())

const ANNA = 'anna@example.com'
const BEN = { id: 'ben', email: 'ben@example.com' }

/** Anna's device with a change that was never sent. Nothing it did so far is among the requests. */
async function annasDevice(session: Session = 'holds') {
  const device = await signedInAs(ANNA)
  await deviceStore().carryOut(withSession(session))
  saveOwn('own-1', 'Never sent')
  await deviceStore().settled()
  return device
}

/** Every function that asks the server for something or removes something, by what the user does with it, what the device's session has to be for that, and what comes of it. */
const FUNCTIONS: Array<[what: string, session: Session, does: (device: AppsDevice) => Promise<unknown>, why: string]> = [
  ['asking for a code', 'ended', () => requestCode(ANNA), 'not-available'],
  ['entering a code', 'ended', ({ server }) => signIn(ANNA, server.codeNow(ANNA) ?? '123456'), 'not-available'],
  ['signing out', 'holds', () => signOut(1), 'not-stored'],
  ['signing out while it is not known what came of a request to delete the account', 'asked', () => signOut(1), 'not-stored'],
  ['removing the account’s data from the device', 'ended', () => removeFromDevice(1), 'not-removed'],
  ['letting another account take the device over', { waiting: BEN }, () => takeOver(1), 'not-removed'],
  ['turning another account away', { waiting: BEN }, () => turnAway(), 'not-available'],
  ['deleting the account', 'holds', ({ account }) => deleteAccount(account.id, 0), 'not-available'],
]

describe('a tab that is outdated, as a newer version of the app is open in another one', () => {
  it.each(FUNCTIONS)('A14: %s comes to nothing: the server is asked for nothing, and the account’s data is as it was', async (_, session, does, why) => {
    const device = await annasDevice(session)
    const newer = await newerVersion()
    const before = await recordsIn(newer)

    expect(await does(device)).toEqual({ ok: false, why })

    expect(deviceStore().mode()).toBe('outdated')
    expect(device.network.requests).toEqual([])
    expect(await recordsIn(newer)).toEqual(before)
    expect(before).toHaveLength(1)
    expect(connectedNow()).toMatchObject({ email: ANNA, session })
  })

  it('A14: signing out in a tab that does not know yet that it is outdated finds that out first', async () => {
    const connection = await breakableConnection()
    const { network } = await annasDevice()
    connection.drop()
    await newerVersion()
    expect(deviceStore().mode()).toBe('stored')

    expect(await signOut(1)).toEqual({ ok: false, why: 'not-stored' })

    expect(deviceStore().mode()).toBe('outdated')
    expect(network.requests).toEqual([])
  })
})

describe('a tab that runs from memory, as its database cannot be opened again', () => {
  /** Anna's device, whose browser has dropped the connection to its database and does not open it. */
  async function lost(session: Session) {
    const connection = await breakableConnection()
    const device = await annasDevice(session)
    connection.drop()
    connection.refuse()
    saveOwn('own-2', 'Waits')
    await deviceStore().settled()
    expect(deviceStore().mode()).toBe('memory')
    return { device, connection }
  }

  it.each(FUNCTIONS)('D8: %s tries to open it first, and comes to nothing when that fails: the server is asked for nothing', async (_, session, does, why) => {
    const { device, connection } = await lost(session)
    const opened = connection.opened()

    expect(await does(device)).toEqual({ ok: false, why })

    expect(connection.opened()).toBeGreaterThan(opened)
    expect(device.network.requests).toEqual([])
    connection.answer()
    expect((await inIndexedDB()).records).toHaveLength(1)
  })

  it('D8: signing out goes on when it can be opened again: the session is ended, and the data removed with what waited', async () => {
    const { device, connection } = await lost('holds')
    connection.answer()

    expect(await signOut(2)).toEqual({ ok: true })

    expect(device.network.requests).toEqual(['POST /api/auth/sign-out'])
    expect((await inIndexedDB()).records).toEqual([])
    expect(connectedNow()).toBeUndefined()
  })
})

describe('a browser that offers no usable IndexedDB', () => {
  it.each<[string, () => Promise<unknown>]>([
    ['asking for a code', () => requestCode(ANNA)],
    ['entering a code', () => signIn(ANNA, '123456')],
  ])('D8: %s is not available, and the server is asked for nothing', async (_, does) => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })
    await startAgain()
    const { network } = visiting()

    expect(await does()).toEqual({ ok: false, why: 'not-available' })

    expect(network.requests).toEqual([])
  })
})
