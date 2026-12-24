import { act, cleanup, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sync } from '../account/account'
import { deviceStore } from '../store/deviceStore'
import { type AppsDevice, browserIs, comesToTheFront, connectedNow, type Network, networkIsBack, online, saveOwn, signedInAs, visiting } from '../test/account'
import { aMoment, notices, open, tap } from '../test/app'
import { breakableConnection } from '../test/connection'
import { resetEngine } from '../test/metronomeEngine'
import { own, routine, store, storedOwn, storeOwn, whenStored } from '../test/routines'
import { withSession } from '../test/sync'
import { create, edit, pull, push } from '../test/sync.contract'
import { heardFrom, inIndexedDB, otherTab } from '../test/tabs'

// When the app syncs, and what follows from how a run ends, with the app's own requests to the stand-in
// server. alphaTab does not run in jsdom, so the notation and the editor are left out, and the metronome's
// engine makes no sound.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))
vi.mock('../audio/metronome', async (original) => ({
  ...(await original<typeof import('../audio/metronome')>()),
  Metronome: (await import('../test/metronomeEngine')).SilentEngine,
}))

beforeEach(resetEngine)
afterEach(() => vi.restoreAllMocks())

const ANNA = 'anna@example.com'
const ENDED = 'Your session has ended. Sign in again to keep syncing.'
const SYNC = ['POST /api/sync', 'GET /api/sync']

/** The names of the records that the account holds. */
const inTheAccount = async ({ elsewhere }: AppsDevice) => (await pull(elsewhere)).live.map(([kind, id]) => `${kind}/${id}`)

describe('when a sync run starts', () => {
  it('Y1: when the app opens on a device that is signed in: what waited is sent, and what changed elsewhere is shown', async () => {
    const device = await signedInAs(ANNA)
    storeOwn(own('own-1', 'My fill'))
    await push(device.elsewhere, [create('exercise', 'own-2', own('own-2', 'From the other device'))])

    open('/exercises')

    expect(await screen.findByText('From the other device')).toBeTruthy()
    await device.network.atRest()
    expect(await inTheAccount(device)).toEqual(['exercise/own-1', 'exercise/own-2'])
  })

  it.each([
    ['when the app becomes visible again', comesToTheFront],
    ['when the network comes back', networkIsBack],
  ])('Y1: %s', async (_, happens) => {
    const device = await signedInAs(ANNA)
    open('/exercises')
    await device.network.atRest()
    await push(device.elsewhere, [create('exercise', 'own-2', own('own-2', 'From the other device'))])
    expect(screen.queryByText('From the other device')).toBeNull()

    happens()

    expect(await screen.findByText('From the other device')).toBeTruthy()
  })

  it('D8: once the changes that waited for IndexedDB are stored: they reach the account, and a reload shows them', async () => {
    const connection = await breakableConnection()
    const device = await signedInAs(ANNA)
    const { reload } = open('/exercises')
    await device.network.atRest()

    // The browser has dropped the connection while the app was in the background, and IndexedDB is not back yet.
    connection.drop()
    connection.refuse()
    comesToTheFront()
    saveOwn('own-1', 'My fill')
    saveOwn('own-1', 'My fill, edited')
    await device.network.atRest()
    expect(deviceStore().mode()).toBe('memory')
    expect(await inTheAccount(device)).toEqual([])

    connection.answer()
    comesToTheFront()
    await device.network.atRest()
    expect(deviceStore().mode()).toBe('stored')
    expect((await pull(device.elsewhere)).changed).toMatchObject([{ id: 'own-1', doc: { exercise: { title: 'My fill, edited' } } }])
    await reload()

    expect(await screen.findByText('My fill, edited')).toBeTruthy()
  })

  it('A14: signing out in a tab that runs from memory removes the account’s data once IndexedDB works again, also what waited', async () => {
    const connection = await breakableConnection()
    const device = await signedInAs(ANNA)
    open('/account')
    saveOwn('own-1', 'My fill')
    await device.network.atRest()
    connection.drop()
    connection.refuse()
    comesToTheFront()
    saveOwn('own-2', 'Another fill')
    await device.network.atRest()
    expect(deviceStore().mode()).toBe('memory')

    connection.answer()
    await tap('Sign out')
    await tap('Sign out anyway')
    await device.network.atRest()

    expect(connectedNow()).toBeUndefined()
    expect(storedOwn()).toEqual([])
    expect((await inIndexedDB()).records).toEqual([])
  })

  it('Y1: not when the app is hidden', async () => {
    const device = await signedInAs(ANNA)
    open('/exercises')
    await device.network.atRest()
    const before = [...device.network.requests]
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')

    comesToTheFront()
    await device.network.atRest()

    expect(device.network.requests).toEqual(before)
  })

  it('Y1: after every save and every delete', async () => {
    const device = await signedInAs(ANNA)
    storeOwn(own('own-1', 'My fill'))
    open('/exercises/own-1')
    await device.network.atRest()
    expect(await inTheAccount(device)).toEqual(['exercise/own-1'])

    await tap('Delete')
    await device.network.atRest()
    expect(await inTheAccount(device)).toEqual([])

    await tap('Routines', 'link')
    await tap('New routine')
    await tap('Save')
    await device.network.atRest()
    expect(await inTheAccount(device)).toEqual([expect.stringMatching(/^routine\//)])
  })

  it('Y2: saves in quick succession, and one made while a run is going on, are all sent, each record once', async () => {
    const device = await signedInAs(ANNA)
    open('/exercises')
    await device.network.atRest()
    const pushed = () => device.network.requests.filter((request) => request === SYNC[0]).length

    device.network.whileNextIsOnItsWay(() => saveOwn('own-3', 'Made during the run'))
    saveOwn('own-1', 'My fill')
    saveOwn('own-2', 'My other fill')
    await device.network.atRest()

    expect(await inTheAccount(device)).toEqual(['exercise/own-1', 'exercise/own-2', 'exercise/own-3'])
    expect(pushed()).toBeLessThanOrEqual(3)
  })
})

describe('a run that starts because the network came back, and gets no answer as it cannot be used yet', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
  afterEach(() => void vi.useRealTimers())

  /** Anna's device, on which nothing waits to be sent, without a network. Every run it starts is one request then. */
  async function withoutNetwork() {
    const device = await signedInAs(ANNA)
    open('/exercises')
    await device.network.atRest()
    device.network.cut()
    device.network.requests.length = 0
    return device
  }
  /** Lets so many seconds pass, and gives how many runs have started in them. */
  async function runsIn(seconds: number, { requests, atRest }: Network) {
    const before = requests.length
    // One by one: a run takes some steps of the store, and only then the wait for the next one begins.
    for (let second = 0; second < seconds; second++) {
      await act(() => vi.advanceTimersByTimeAsync(1000))
      await atRest()
    }
    return requests.length - before
  }
  /** The browser says that the network is back, and the run that starts then gets no answer. */
  async function backTooEarly(network: Network) {
    networkIsBack()
    await network.atRest()
    expect(network.requests).toHaveLength(1)
  }

  it('Y1: is tried again after 5 seconds and then after 15, and not after that', async () => {
    const { network } = await withoutNetwork()
    await backTooEarly(network)

    expect(await runsIn(4, network)).toBe(0)
    expect(await runsIn(1, network)).toBe(1)
    expect(await runsIn(14, network)).toBe(0)
    expect(await runsIn(1, network)).toBe(1)
    expect(await runsIn(60, network)).toBe(0)
  })

  it.each([
    ['the first time', 5],
    ['the second time', 20],
  ])('Y1: when it goes through %s it is tried again, what changed elsewhere is shown, and nothing is tried after that', async (_, seconds) => {
    const { network, elsewhere } = await withoutNetwork()
    await push(elsewhere, [create('exercise', 'own-2', own('own-2', 'From the other device'))])
    await backTooEarly(network)
    await runsIn(seconds - 1, network)
    network.mend()

    expect(await runsIn(1, network)).toBe(1)
    expect(screen.getByText('From the other device')).toBeTruthy()
    expect(await runsIn(60, network)).toBe(0)
  })

  it.each([
    ['the app comes to the front', comesToTheFront],
    ['something is saved', () => saveOwn('own-1', 'My fill')],
  ])('Y1: a run that starts because %s takes its place, and is not tried again itself', async (_, happens) => {
    const { network } = await withoutNetwork()
    await backTooEarly(network)
    await runsIn(3, network)

    act(happens)

    expect(await runsIn(1, network)).toBe(1)
    expect(await runsIn(60, network)).toBe(0)
  })

  it('Y1: a run that is asked for while it is under way takes its place, too', async () => {
    const { network } = await withoutNetwork()
    network.mend()
    // The request arrives, and its answer is lost.
    network.whileNextIsOnItsWay(() => {
      comesToTheFront()
      network.cut()
      throw new TypeError('Failed to fetch')
    })
    networkIsBack()
    await network.atRest()

    expect(network.requests).toHaveLength(2)
    expect(await runsIn(60, network)).toBe(0)
  })

  it('Y1: when the app comes to the front in the same moment, it is one run, and is tried again', async () => {
    const { network } = await withoutNetwork()
    networkIsBack()
    comesToTheFront()
    await network.atRest()

    expect(network.requests).toHaveLength(1)
    expect(await runsIn(5, network)).toBe(1)
  })

  it('Y1: when the network comes back again meanwhile, the 5 seconds begin anew', async () => {
    const { network } = await withoutNetwork()
    await backTooEarly(network)
    await runsIn(3, network)
    networkIsBack()
    await network.atRest()
    expect(network.requests).toHaveLength(2)

    expect(await runsIn(4, network)).toBe(0)
    expect(await runsIn(1, network)).toBe(1)
    expect(await runsIn(15, network)).toBe(1)
    expect(await runsIn(60, network)).toBe(0)
  })

  it.each([
    ['the browser is offline again', () => browserIs('offline')],
    ['the tab is hidden', () => void vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')],
  ])('Y1: nothing is tried again when %s', async (_, happens) => {
    const { network } = await withoutNetwork()
    await backTooEarly(network)

    act(happens)

    expect(await runsIn(60, network)).toBe(0)
  })

  it('Y1: nothing is tried again once the app is closed', async () => {
    const { network } = await withoutNetwork()
    await backTooEarly(network)
    cleanup()
    expect(await runsIn(60, network)).toBe(0)
  })

  it('Y1: nor when it is closed while the run is under way', async () => {
    const { network } = await withoutNetwork()
    network.mend()
    let loseTheAnswer = () => {}
    await new Promise<void>((arrived) => {
      network.whileNextIsOnItsWay(
        () =>
          new Promise((_, reject) => {
            loseTheAnswer = () => reject(new TypeError('Failed to fetch'))
            arrived()
          }),
      )
      networkIsBack()
    })
    cleanup()
    loseTheAnswer()

    expect(await runsIn(60, network)).toBe(0)
  })

  it.each([
    [500, 'server-error'],
    [429, 'too-many'],
  ])('Y1: a run that is answered is not tried again, whatever the answer is: %i %s', async (status, error) => {
    const { network } = await withoutNetwork()
    network.answerWith(status, { error })
    await backTooEarly(network)

    expect(await runsIn(60, network)).toBe(0)
  })

  it('Y1: a run that starts for any other reason and gets no answer is not tried again', async () => {
    const { network } = await withoutNetwork()
    comesToTheFront()
    await network.atRest()
    expect(network.requests).toHaveLength(1)

    expect(await runsIn(60, network)).toBe(0)
  })
})

describe('a device that does not sync', () => {
  /** Everything that starts a run on a device that syncs, one after the other. */
  async function everyTrigger(page: ReturnType<typeof open>) {
    comesToTheFront()
    networkIsBack()
    await tap('Routines', 'link')
    await tap('New routine')
    await tap('Save')
    await whenStored()
    await page.reload()
  }

  it('S4: a device that is not signed in sends nothing, whatever the user does outside the account page and whenever the app is opened', async () => {
    const { network } = visiting()
    storeOwn(own('own-1', 'My fill'))
    const page = open('/exercises/own-1')
    await tap('Delete')

    await everyTrigger(page)
    await network.atRest()

    expect(network.requests).toEqual([])
  })

  it('Y3: a device whose session has ended sends nothing on any of the triggers, in any tab', async () => {
    const { network } = await signedInAs(ANNA)
    storeOwn(own('own-1', 'My fill'))
    await deviceStore().carryOut(withSession('ended'))
    const page = open('/exercises')

    await everyTrigger(page)
    const tab = await otherTab()
    saveOwn('own-1', 'My fill, again')
    saveOwn('own-2', 'Made in the other tab', tab)
    await heardFrom(tab)
    await network.atRest()

    expect(network.requests).toEqual([])
    expect(storedOwn()).toEqual([own('own-1', 'My fill, again'), own('own-2', 'Made in the other tab')])
  })
})

describe('a run that gets no answer', () => {
  it.each<[string, (device: AppsDevice) => void]>([
    ['no network', ({ network }) => network.cut()],
    ['a server error', ({ network }) => network.answerWith(500, { error: 'server-error' })],
    ['a server whose sign-in is not set up', ({ network }) => network.answerWith(503, { error: 'auth-not-configured' })],
    ['a page of a proxy', ({ network }) => network.answerWith(401, '<h1>Sign in to the hotel network</h1>')],
  ])('Y13: %s: nothing is lost, nothing is said, the device stays signed in, and the next trigger sends what waited', async (_, breaks) => {
    const device = await signedInAs(ANNA)
    breaks(device)
    storeOwn(own('own-1', 'My fill'))
    open('/exercises')
    await device.network.atRest()
    await aMoment()

    expect(notices()).toEqual([])
    expect(connectedNow()).toMatchObject({ account: device.account.id, session: 'holds' })
    expect(storedOwn()).toEqual([own('own-1', 'My fill')])

    device.network.mend()
    networkIsBack()
    await device.network.atRest()
    expect(await inTheAccount(device)).toEqual(['exercise/own-1'])
  })

  it('A7: started without a network, the device is still signed in and everything works', async () => {
    const device = await signedInAs(ANNA)
    storeOwn(own('own-1', 'My fill'))
    const page = open('/exercises')
    await device.network.atRest()
    device.network.cut()

    await page.reload()
    await tap('Routines', 'link')
    await tap('New routine')
    await tap('Save')
    await device.network.atRest()

    expect(screen.getByRole('heading', { name: 'New routine' })).toBeTruthy()
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'holds' })
  })
})

describe('a run that the server refuses for want of a session', () => {
  it('A8: ends the session on the device: a notice says so once, everything is kept and goes on working, and sync stops', async () => {
    const device = await signedInAs(ANNA)
    storeOwn(own('own-1', 'My fill'))
    device.server.endSessionsOf(device.account.id)
    const page = open('/exercises')

    expect(await screen.findByText(ENDED)).toBeTruthy()
    await device.network.atRest()
    const before = [...device.network.requests]
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'ended' })

    comesToTheFront()
    networkIsBack()
    await tap(/My fill/)
    await device.network.atRest()
    await aMoment()
    expect(notices()).toEqual([ENDED])
    expect(storedOwn()).toEqual([own('own-1', 'My fill')])
    expect(device.network.requests).toEqual(before)

    await page.reload()
    await device.network.atRest()
    expect(device.network.requests).toEqual(before)
  })
})

describe('a delete that the account did not take', () => {
  it('Y6: a notice says that the exercise was changed on another device, so it was not deleted', async () => {
    const device = await signedInAs(ANNA)
    storeOwn(own('own-1', 'Paradiddle'))
    open('/exercises/own-1')
    await device.network.atRest()
    const { cursor } = await pull(device.elsewhere)
    await push(device.elsewhere, [edit('exercise', 'own-1', cursor, own('own-1', 'Paradiddle'))])

    await tap('Delete')

    expect(await screen.findByText('‘Paradiddle’ was changed on another device, so it was not deleted')).toBeTruthy()
    await device.network.atRest()
    expect(storedOwn()).toHaveLength(1)
    expect(notices()).toHaveLength(1)
  })
})

describe('a run that the server refuses because another account is signed in on the browser', () => {
  /** A device that is connected to Anna's account, in a browser that is signed in to another one. */
  async function withAnothersSession() {
    const device = await signedInAs(ANNA)
    const { browser, account: ben } = device.server.signedIn('ben@example.com')
    const network = online(browser)
    storeOwn(own('own-1', 'Anna’s fill'))
    return { ...device, network, ben }
  }

  it('Y3: stops sync and removes nothing: the device asks who is signed in, and the other account waits for the user’s answer', async () => {
    const { network, ben, server } = await withAnothersSession()
    open('/exercises')
    await network.atRest()

    expect(network.requests).toEqual(['POST /api/sync', 'GET /api/auth/get-session'])
    expect(connectedNow()).toMatchObject({ email: ANNA, session: { waiting: ben } })
    expect(storedOwn()).toEqual([own('own-1', 'Anna’s fill')])
    expect((await pull(server.deviceOf(ben.id))).live).toEqual([])

    comesToTheFront()
    networkIsBack()
    await network.atRest()
    expect(network.requests).toHaveLength(2)
  })

  it('Y3: whoever asked for the same run, the server is asked once who is signed in', async () => {
    const { network } = await withAnothersSession()
    await Promise.all([sync(), sync()])
    expect(network.requests).toEqual(['POST /api/sync', 'GET /api/auth/get-session'])
  })

  it('A8: the user is told that the session has ended: sync has stopped, and only the account page says why', async () => {
    const { network } = await withAnothersSession()
    open('/exercises')

    expect(await screen.findByText(ENDED)).toBeTruthy()
    await network.atRest()
    expect(notices()).toEqual([ENDED])
  })

  it('A9: when the server says by then that the device’s own account is signed in, sync goes on', async () => {
    const device = await signedInAs(ANNA)
    storeOwn(own('own-1', 'My fill'))
    await whenStored()
    device.network.answerWith(409, { error: 'wrong-account' })
    device.network.whileNextIsOnItsWay(() => device.network.mend())
    open('/exercises')
    await device.network.atRest()

    expect(device.network.requests).toEqual(['POST /api/sync', 'GET /api/auth/get-session'])
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'holds' })
    await aMoment()
    expect(notices()).toEqual([])

    act(networkIsBack)
    await device.network.atRest()
    expect(await inTheAccount(device)).toEqual(['exercise/own-1'])
  })

  it('A8: when the server does not say who is signed in, nothing changes', async () => {
    const device = await signedInAs(ANNA)
    device.network.answerWith(409, { error: 'wrong-account' })
    open('/exercises')
    await device.network.atRest()

    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'holds' })
    await aMoment()
    expect(notices()).toEqual([])
  })
})

describe('a routine and what the account changes of it while the app runs', () => {
  it('E12: a run that the app starts by itself while a routine is practised neither moves nor ends the practice', async () => {
    const device = await signedInAs(ANNA)
    store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }, { id: 'i2', exerciseId: 'shuffle', tempo: 70 }))
    const page = open('/routines/r1/practise')
    await device.network.atRest()
    const { cursor } = await pull(device.elsewhere)
    await push(device.elsewhere, [edit('routine', 'r1', cursor, routine('r1', 'Evening'))])
    await tap('Next')

    act(networkIsBack)
    await device.network.atRest()

    expect(page.path()).toBe('/routines/r1/practise')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^Warm-up\s*2 of 2$/)
    await tap('Stop practising')
    expect(await screen.findByRole('heading', { name: 'Evening' })).toBeTruthy()
  })
})
