import { describe, expect, it } from 'vitest'
import { hearing, takingOver } from '../../account/decision'
import { freshIds } from '../../account/freshIds'
import { accountOf, newAccount, signedIn, withSession } from '../../test/sync'
import { behindTab, heardFrom, inIndexedDB, otherTab, shownAgain, startAgain, storeInMeta } from '../../test/tabs'
import { type Account, connecting, type DeviceStep, forgettingAccount, REMOVALS, removingAccountData, type Session } from '../device'
import { createDeviceStore, type DeviceStore, deviceStore } from '../deviceStore'
import { type Change, removing } from '../held'
import type { DeviceRecord } from '../record'

// How often an account's data was removed from the device: that is how a tab, also one that was asleep, tells
// that what it shows is gone from a device that has only forgotten its account (rules A14 and A17).

const ANNA: Account = { id: 'anna', email: 'anna@example.com' }
const ANNA_AGAIN: Account = { id: 'anna-2', email: 'anna@example.com' }
const BEN: Account = { id: 'ben', email: 'ben@example.com' }

const fill: DeviceRecord = { kind: 'exercise', id: 'a', arrival: 1, state: 'synced', doc: { title: 'My fill' }, savedAt: 1, base: 3 }
const warmUp: DeviceRecord = { ...fill, kind: 'routine', id: 'r' }
const settings: DeviceRecord = { ...fill, kind: 'settings', id: 'user' }
const deleted: DeviceRecord = { ...fill, id: 'b', state: 'unsent', doc: null }

/** The app's device connected to Anna's account, holding these records, with what it knows of its session. */
async function annasDevice(session: Session, ...records: DeviceRecord[]) {
  await deviceStore().carryOut(connecting(ANNA))
  await deviceStore().carryOut(({ remembered }) => ({ changes: records.map((record): Change => [record, record]), remembered, answer: undefined }))
  await deviceStore().carryOut(withSession(session))
}

const does = (step: DeviceStep<unknown>) => (tab: DeviceStore) => void tab.carryOut(step)
const removes = does(removingAccountData)
const forgets = does(forgettingAccount(freshIds()))
const signsIn = (account: Account) => does(hearing({ account }, freshIds()))
const saves = (record: DeviceRecord) => (tab: DeviceStore) => tab.change(() => [[record, record]])
const madeSince: DeviceRecord = { ...fill, id: 'c', arrival: 0, state: 'unsent', base: null }

describe('whether an account’s data has gone from the device while a tab was asleep', () => {
  it.each<[string, Session | 'nobody', DeviceRecord[], Array<(tab: DeviceStore) => void>, boolean]>([
    ['A14: it was removed', 'holds', [fill, settings], [removes], true],
    ['A14: it was removed, and something new was made since', 'holds', [fill], [removes, saves(madeSince)], true],
    ['A14: it was removed, and something was made since under an id it had', 'holds', [fill], [removes, saves({ ...madeSince, id: 'a' })], true],
    ['A14: it was removed, and the same account was signed in again', 'holds', [fill], [removes, signsIn(ANNA)], true],
    ['A14: another account took the device over', { waiting: BEN }, [], [does(takingOver(0))], true],
    ['A14: the user signed out of an account that held nothing', 'holds', [], [removes], true],
    ['A14: the user signed out of an account that held the settings only', 'holds', [settings], [removes], true],
    ['A14: somebody signed in and out again', 'nobody', [], [signsIn(ANNA), removes], true],
    ['A17: the account was deleted', 'asked', [fill, settings], [forgets], false],
    ['A17: the account was deleted, and the tab had not heard that it was asked to be', 'holds', [fill, deleted], [does(withSession('asked')), forgets], false],
    ['A17: an account that held a routine only was deleted', 'holds', [warmUp], [forgets], false],
    ['A17: an account that held nothing was deleted', 'holds', [], [forgets], false],
    ['A17: an account whose last exercise was deleted before was deleted itself', 'asked', [deleted], [forgets], false],
    ['A17: the account was deleted, and somebody else signed in', 'holds', [fill], [forgets, signsIn(BEN)], false],
    ['A18: the address was signed in to its next account', 'ended', [fill], [signsIn(ANNA_AGAIN)], false],
    ['A18: the address was signed in to its next account, and the device held nothing', 'ended', [], [signsIn(ANNA_AGAIN)], false],
    ['A14: nobody was signed in, and somebody signs in', 'nobody', [], [signsIn(ANNA)], false],
    ['A14: nobody was signed in, so there was nothing to remove', 'nobody', [], [saves(madeSince), removes], false],
    ['A8: the session ended', 'holds', [fill], [does(withSession('ended'))], false],
    ['Y5: the account’s last exercise was deleted', 'holds', [fill], [(tab) => tab.change(removing(fill, 2))], false],
  ])('%s', async (_, session, records, steps, gone) => {
    if (session !== 'nobody') await annasDevice(session, ...records)
    const before = deviceStore().removals()

    await behindTab((tab) => {
      for (const step of steps) step(tab)
    })
    await shownAgain()

    expect(deviceStore().removals()).toEqual({ times: before.times + (gone ? 1 : 0), here: false })
  })
})

describe('the count of removals', () => {
  it('A14: goes up by one with each, in every tab, says in which tab the last one was made, and is still known after a restart', async () => {
    // Before the store has looked, too.
    expect(createDeviceStore().removals()).toEqual({ times: 0, here: false })
    await annasDevice('holds', fill)
    const tab = await otherTab()
    expect([deviceStore().removals(), tab.removals()]).toEqual([
      { times: 0, here: false },
      { times: 0, here: false },
    ])

    await deviceStore().carryOut(removingAccountData)
    await tab.settled()
    expect([deviceStore().removals(), tab.removals()]).toEqual([
      { times: 1, here: true },
      { times: 1, here: false },
    ])

    await deviceStore().carryOut(connecting(BEN))
    await tab.carryOut(removingAccountData)
    await heardFrom(tab)
    expect([deviceStore().removals(), tab.removals()]).toEqual([
      { times: 2, here: false },
      { times: 2, here: true },
    ])

    await startAgain()
    expect(deviceStore().removals()).toEqual({ times: 2, here: false })
  })

  it('A14: is never taken away: signing in, a sync run, a session that ends and forgetting the account leave it, and so does everything the user saves', async () => {
    await annasDevice('holds', fill)
    await deviceStore().carryOut(removingAccountData)
    const counted = deviceStore().removals()

    const account = await newAccount()
    const { save, sync } = await signedIn(account)
    save(madeSince, { title: 'Made since' })
    expect(await sync()).toEqual({ ended: 'synced', kept: [] })
    await deviceStore().carryOut(withSession('ended'))
    await deviceStore().carryOut(hearing({ account: { ...accountOf(account), id: 'the-next' } }, freshIds()))
    await deviceStore().carryOut(forgettingAccount(freshIds()))

    expect((await inIndexedDB()).meta.get(REMOVALS)).toBe(1)
    // The same object, so nothing that follows it is drawn again.
    expect(deviceStore().removals()).toBe(counted)
  })

  it.each([['1'], [-1], [1.5], [null]])('D1: is 0 when what is stored is no count: %j', async (stored) => {
    await storeInMeta(REMOVALS, stored)
    await startAgain()
    expect(deviceStore().removals().times).toBe(0)

    await deviceStore().carryOut(connecting(ANNA))
    await deviceStore().carryOut(removingAccountData)
    expect((await inIndexedDB()).meta.get(REMOVALS)).toBe(1)
  })
})
