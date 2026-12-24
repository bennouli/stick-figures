import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { askedFor, rememberCodeStep } from '../account/codeStep'
import { declining } from '../account/decision'
import { type Account, connecting, type Session } from '../store/device'
import { deviceStore } from '../store/deviceStore'
import { comesToTheFront, connectedNow, enterCode, field, networkIsBack, online, saveOwn, sendCode, signedInAs, signInOnThePage } from '../test/account'
import { aMoment, notices, open, tap } from '../test/app'
import { newerVersion } from '../test/connection'
import { everythingStored, own, routine, store, stored, storedOwn, storeOwn, whenStored } from '../test/routines'
import { sessionOf } from '../test/signIn.contract'
import { standInServer } from '../test/standInServer'
import { withSession } from '../test/sync'
import { create, edit, pull, push } from '../test/sync.contract'
import { behindTab, heardFrom, inIndexedDB, otherTab, startAgain } from '../test/tabs'

// The account page of a device that is signed in, or whose session has ended, against the stand-in server.
// alphaTab does not run in jsdom, so the notation and the editor are left out.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const ANNA = 'anna@example.com'
const BEN = 'ben@example.com'
const ENDED = 'Your session has ended. Everything on this device is still here.'
const ENDED_NOTICE = 'Your session has ended. Sign in again to keep syncing.'
const page = () => screen.getByRole('main').textContent ?? ''
/** The question before another account takes the device over, once it is there. */
const question = () => screen.findByRole('dialog')
const answer = async (name: string) => userEvent.click(within(await question()).getByRole('button', { name }))

describe('the account page of a device that is signed in', () => {
  it('P4: shows the account’s address and the sync status, and asks for no address', async () => {
    const { network } = await signedInAs(ANNA)
    open('/account')
    await network.atRest()
    expect(screen.getByText(ANNA)).toBeTruthy()
    expect(screen.getByText('All synced')).toBeTruthy()
    expect(screen.queryByText(/a version on this device/)).toBeNull()
    expect(screen.queryByLabelText('Email address')).toBeNull()
  })

  it('A7: started without a network, it shows the same, and what waits', async () => {
    const { network } = await signedInAs(ANNA)
    network.cut()
    storeOwn(own('own-1', 'My fill'))
    await whenStored()
    open('/account')
    expect(screen.getByText(ANNA)).toBeTruthy()
    expect(screen.getByText('1 change not sent yet')).toBeTruthy()
  })

  it('Y14: counts the unsent exercises and routines, not the settings and Keep running, and says when everything is synced', async () => {
    const { network } = await signedInAs(ANNA)
    network.cut()
    storeOwn(own('own-1', 'My fill'), own('own-2', 'My other fill'))
    store({ ...routine('r1', 'Warm-up'), keepRunning: false })
    open('/account')
    expect(await screen.findByText('3 changes not sent yet')).toBeTruthy()
    expect(screen.queryByText('All synced')).toBeNull()

    network.mend()
    networkIsBack()
    expect(await screen.findByText('All synced')).toBeTruthy()
    expect(screen.queryByText(/not sent yet/)).toBeNull()
  })

  it('Y13: when the account has sent too much for now, the page says what is not sent yet and nothing of a network, and the next ordinary run sends it', async () => {
    const { network, elsewhere: phone } = await signedInAs(ANNA)
    network.answerWith(429, { error: 'too-many' })
    storeOwn(own('own-1', 'My fill'))
    await whenStored()
    open('/account')
    await network.atRest()
    expect(network.requests).toEqual(['POST /api/sync'])
    expect(screen.getByText('1 change not sent yet')).toBeTruthy()
    expect(screen.queryByText('All synced')).toBeNull()
    expect(screen.queryByText(/network/)).toBeNull()
    expect(notices()).toEqual([])

    network.mend()
    comesToTheFront()
    expect(await screen.findByText('All synced')).toBeTruthy()
    expect((await pull(phone)).live).toEqual([['exercise', 'own-1']])
  })

  it('Y14: a swap is counted in a line of its own: “All synced” is not said beside it, and what is not sent yet is', async () => {
    const { network, elsewhere: phone } = await signedInAs(ANNA)
    storeOwn(own('own-1', 'My fill'))
    open('/account')
    await network.atRest()
    const { cursor } = await pull(phone)
    await push(phone, [edit('exercise', 'own-1', cursor, own('own-1', 'Edited elsewhere'))])
    network.cut()
    act(() => saveOwn('own-1', 'Edited here'))
    await whenStored()
    expect(screen.queryByText(/has a version/)).toBeNull()
    network.mend()

    networkIsBack()

    expect(await screen.findByText('1 has a version on this device that was never sent')).toBeTruthy()
    await network.atRest()
    expect(screen.getByRole('status').textContent).toBe('1 has a version on this device that was never sent')

    network.cut()
    act(() => saveOwn('own-2', 'Never sent'))
    expect(await screen.findByText('1 change not sent yet')).toBeTruthy()
    expect(screen.getByText('1 has a version on this device that was never sent')).toBeTruthy()
    expect(screen.queryByText('All synced')).toBeNull()
  })

  it('Y8: a change that is too large is named with its reason', async () => {
    const { network } = await signedInAs(ANNA)
    // An exercise that the sheet editor made keeps its text as its source.
    storeOwn({ ...own('own-1', 'Paradiddle'), source: { editor: 'sheet', doc: 'x'.repeat(300_000) } }, own('own-2', 'My fill'))
    open('/account')
    await network.atRest()
    expect(screen.getByText('‘Paradiddle’ is too large to sync.')).toBeTruthy()
    expect(screen.getByText('1 change not sent yet')).toBeTruthy()
  })

  it.each([
    ['account-full', 'Your account is full. Delete something to sync ‘Paradiddle’.'],
    ['invalid', '‘Paradiddle’ could not be synced.'],
  ])('Y8: a change that the server rejects as %s is named with its reason', async (reason, text) => {
    const { network } = await signedInAs(ANNA)
    storeOwn(own('own-1', 'Paradiddle'))
    await whenStored()
    network.answerWith(200, { answers: [{ status: 'rejected', reason }] })
    open('/account')
    expect(await screen.findByText(text)).toBeTruthy()
    expect(screen.getByText('1 change not sent yet')).toBeTruthy()
  })
})

describe('a tab that has not heard that another one connected the device', () => {
  /** This tab is open on a device nobody has signed in on. Another connects it to Anna's account, and only the browser says something here. */
  async function connectedBehindThisTab(signedInNow?: string) {
    const server = standInServer()
    const { account, browser } = server.signedIn(ANNA)
    const network = online(signedInNow === ANNA ? browser : signedInNow ? server.signedIn(signedInNow).browser : server.browser())
    open('/account')
    await network.atRest()
    await behindTab((tab) => void tab.carryOut(connecting(account)))
    expect(connectedNow()).toBeUndefined()
    networkIsBack()
    await network.atRest()
    expect(network.requests).toContain('GET /api/sync')
  }

  it('A8: says that the session has ended when a run of its own finds that out', async () => {
    await connectedBehindThisTab()
    expect(notices()).toEqual([ENDED_NOTICE])
    expect(connectedNow()?.session).toBe('ended')
  })

  it('A10: asks when a run of its own finds another account signed in', async () => {
    await connectedBehindThisTab(BEN)
    expect(notices()).toEqual([ENDED_NOTICE])
    expect((await question()).textContent).toContain(BEN)
  })

  it('Y14: shows that everything is synced after a run of its own', async () => {
    await connectedBehindThisTab(ANNA)
    expect(screen.getByText('All synced')).toBeTruthy()
    expect(notices()).toEqual([])
  })
})

/** The app's device with Anna's data on it: a synced exercise, a cursor, and `unsent` changes that were never sent. Her session has ended. */
async function annasSessionEnded(unsent = 1) {
  const device = await signedInAs(ANNA)
  await push(device.elsewhere, [create('exercise', 'own-0', own('own-0', 'Synced'))])
  const app = open('/account')
  await device.network.atRest()
  device.server.endSessionsOf(device.account.id)
  await deviceStore().carryOut(withSession('ended'))
  for (let made = 1; made <= unsent; made++) saveOwn(`own-${made}`, `Never sent ${made}`)
  await device.network.atRest()
  device.network.requests.length = 0
  return { ...device, app }
}

describe('the account page of a device whose session has ended', () => {
  it('P5: says so and that everything is still here, and has the form to sign in again with the address filled in', async () => {
    const { network } = await annasSessionEnded()
    expect(screen.getByText(ENDED)).toBeTruthy()
    expect((await field('Email address')).value).toBe(ANNA)
    expect(screen.queryByText(/not sent yet|All synced/)).toBeNull()
    expect(network.requests).toEqual([])
  })

  it('A8: a device whose store fails just as its session ends says that it stores nothing, and nothing of the session', async () => {
    const { network } = await signedInAs(ANNA)
    open('/account')
    await network.atRest()
    network.answerWith(401, { error: 'not-signed-in' })
    network.whileNextIsOnItsWay(() => {
      vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
        throw new DOMException('No room', 'QuotaExceededError')
      })
    })
    networkIsBack()

    await waitFor(() => expect(deviceStore().mode()).toBe('memory'))
    await network.atRest()
    await aMoment()
    expect(notices()).toEqual(['This browser does not let the app save your changes. They are lost when you close it.'])
  })

  it('A8: the open page changes when the session ends', async () => {
    const { server, network, account } = await signedInAs(ANNA)
    open('/account')
    await network.atRest()
    expect(screen.queryByText(ENDED)).toBeNull()

    server.endSessionsOf(account.id)
    networkIsBack()

    expect(await screen.findByText(ENDED)).toBeTruthy()
    expect(await screen.findByText('Your session has ended. Sign in again to keep syncing.')).toBeTruthy()
  })

  it('A9: signing in again as the same account resumes sync, asks nothing, and sends what waited', async () => {
    const { server, network, elsewhere: phone } = await annasSessionEnded(2)
    await signInOnThePage(server, ANNA)

    expect(await screen.findByText('All synced')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    await network.atRest()
    expect((await pull(phone)).live).toEqual([['exercise', 'own-0'], ['exercise', 'own-1'], ['exercise', 'own-2']])
    await aMoment()
    // Nothing was made without an account, so nothing was added to it (rule A11).
    expect(notices()).toEqual([])
  })
})

describe('signing in as another account while the device holds the data of the one before', () => {
  /** Ben, who has an exercise in his account already, signs in on the device that holds Anna's data. */
  async function benSignsIn(unsent = 1) {
    const device = await annasSessionEnded(unsent)
    const { browser, account: ben } = device.server.signedIn(BEN)
    const bens = device.server.deviceOf(ben.id)
    await push(bens, [create('exercise', 'bens', own('bens', 'Ben’s fill'))])
    const before = { meta: (await inIndexedDB()).meta, ...everythingStored() }
    await signInOnThePage(device.server, BEN)
    await question()
    return { ...device, ben, bens, before, bensOtherBrowser: browser }
  }

  it('A10: asks first: names both addresses and says how many changes were never sent', async () => {
    await benSignsIn(3)
    const asked = await question()
    expect(asked.textContent).toContain('This device still holds the exercises and routines of anna@example.com. Signing in as ben@example.com removes them from this device.')
    expect(asked.textContent).toContain('3 changes were never sent and will be lost.')
    expect(within(asked).getAllByRole('button').map((button) => button.textContent)).toEqual(['Cancel', 'Remove and sign in', 'Close'])
  })

  it('A10: says nothing of changes when there are none', async () => {
    await benSignsIn(0)
    expect((await question()).textContent).not.toContain('never sent')
  })

  it('A10: while the question is open nothing starts a run, in no tab, and nothing reaches the sync routes', async () => {
    const { network, bens } = await benSignsIn()
    network.requests.length = 0

    networkIsBack()
    comesToTheFront()
    const tab = await otherTab()
    saveOwn('own-1', 'Saved in the other tab', tab)
    saveOwn('own-2', 'Saved in this tab')
    await heardFrom(tab)
    await network.atRest()

    expect(network.requests).toEqual([])
    expect((await pull(bens)).live).toEqual([['exercise', 'bens']])
    expect(connectedNow()).toMatchObject({ email: ANNA, session: { waiting: { email: BEN } } })
  })

  it('A10: a question left open is still there after a reload', async () => {
    const { app } = await benSignsIn()
    await app.reload()
    expect((await question()).textContent).toContain(BEN)
  })

  it('A10: Cancel ends the new session again and leaves the device as it was', async () => {
    const { network, before, server, bensOtherBrowser } = await benSignsIn()
    await answer('Cancel')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await network.atRest()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(screen.getByText(ENDED)).toBeTruthy()
    expect((await field('Email address')).value).toBe(ANNA)
    expect({ meta: (await inIndexedDB()).meta, ...everythingStored() }).toEqual(before)
    // The browser is signed in to nobody, and Ben's other browser still is to him.
    expect(network.requests.at(-1)).toBe('POST /api/auth/sign-out')
    expect(await (await fetch('/api/auth/get-session')).json()).toBeNull()
    expect(await sessionOf(bensOtherBrowser)).toMatchObject({ email: BEN })
    // Anna can sign in again, and nothing of hers is gone.
    await signInOnThePage(server, ANNA)
    expect(await screen.findByText('All synced')).toBeTruthy()
    expect(storedOwn()).toHaveLength(2)
  })

  it.each<[string, (network: Awaited<ReturnType<typeof benSignsIn>>['network']) => void, string]>([
    ['without a network', (network) => network.cut(), 'This needs a network connection.'],
    ['on a server that refuses', (network) => network.answerWith(503, { error: 'auth-not-configured' }), 'Signing in is not available at the moment.'],
  ])('A10: Cancel %s ends nothing: the question stays and says why, and nothing reaches the sync routes', async (_, breaks, text) => {
    const { network, ben, bens } = await benSignsIn()
    const asked = { meta: (await inIndexedDB()).meta, ...everythingStored() }
    breaks(network)
    await answer('Cancel')

    await waitFor(() => expect(screen.queryByRole('alert')?.textContent).toBe(text))
    expect(await question()).toBeTruthy()
    expect({ meta: (await inIndexedDB()).meta, ...everythingStored() }).toEqual(asked)
    expect(connectedNow()).toMatchObject({ email: ANNA, session: { waiting: ben } })

    network.mend()
    network.requests.length = 0
    networkIsBack()
    comesToTheFront()
    await network.atRest()
    expect(network.requests).toEqual([])
    expect((await pull(bens)).live).toEqual([['exercise', 'bens']])
  })

  it('A10: Cancel after the network is back ends the new session on the server', async () => {
    const { network, before } = await benSignsIn()
    network.cut()
    await answer('Cancel')
    await screen.findByRole('alert')
    network.mend()
    expect(await (await fetch('/api/auth/get-session')).json()).toMatchObject({ user: { email: BEN } })

    await answer('Cancel')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await (await fetch('/api/auth/get-session')).json()).toBeNull()
    expect({ meta: (await inIndexedDB()).meta, ...everythingStored() }).toEqual(before)
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'ended' })
  })

  it.each([
    ['the Close button', () => tap('Close')],
    ['Escape', () => userEvent.keyboard('{Escape}')],
  ])('A10: closing the question with %s answers nothing: the page shows that it is open, and it can be opened and answered from there', async (_, close) => {
    const { network, ben } = await benSignsIn()
    network.requests.length = 0
    await close()

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(network.requests).toEqual([])
    expect(connectedNow()).toMatchObject({ email: ANNA, session: { waiting: ben } })
    expect(page()).toContain('Signing in as ben@example.com removes them from this device.')
    // Neither a way to sign in a third account nor one to remove the data: the question comes first.
    expect(screen.queryByLabelText('Email address')).toBeNull()

    await tap('Answer')
    await answer('Remove and sign in')
    expect(await screen.findByText(BEN)).toBeTruthy()
  })

  it('A10: a Cancel that fails after the question was closed says so on the page', async () => {
    const { network } = await benSignsIn()
    let goOn = () => {}
    network.whileNextIsOnItsWay(async () => {
      await new Promise<void>((resolve) => void (goOn = resolve))
      throw new TypeError('Failed to fetch')
    })
    await answer('Cancel')
    await tap('Close')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    goOn()
    expect((await screen.findByRole('alert')).textContent).toBe('This needs a network connection.')
  })

  it('A10: while the question is open the rest of the app works as with an ended session, and it asks again on the account page', async () => {
    const { network, app } = await benSignsIn()
    network.requests.length = 0
    await tap('Close')
    await tap('Exercises', 'link')
    expect(app.path()).toBe('/exercises')
    await tap(/Never sent 1/)
    await tap('Delete')
    await tap('Routines', 'link')
    await tap('New routine')
    await tap('Save')
    await whenStored()
    await network.atRest()

    expect(storedOwn()).toEqual([own('own-0', 'Synced')])
    expect(stored().map(({ name }) => name)).toEqual(['New routine'])
    expect(network.requests).toEqual([])
    await tap('Account', 'link')
    expect((await question()).textContent).toContain(BEN)
  })

  it('A10: after Confirm the device holds nothing of the earlier account, is connected to the new one, and the new one received nothing of the earlier', async () => {
    const { network, bens, ben, elsewhere: annasPhone } = await benSignsIn()
    await answer('Remove and sign in')

    expect(await screen.findByText(BEN)).toBeTruthy()
    await network.atRest()
    expect(page()).toContain('All synced')
    expect(connectedNow()).toMatchObject({ account: ben.id, email: BEN, session: 'holds' })
    expect(storedOwn()).toEqual([own('bens', 'Ben’s fill')])
    expect((await pull(bens)).live).toEqual([['exercise', 'bens']])
    expect((await pull(annasPhone)).live).toEqual([['exercise', 'own-0']])
    await aMoment()
    expect(notices()).toEqual([])

    await tap('Exercises', 'link')
    expect(await screen.findByText('Ben’s fill')).toBeTruthy()
    expect(screen.queryByText('Synced')).toBeNull()
  })

  it('A10: an answer that another tab gave closes the question here', async () => {
    await benSignsIn()
    const tab = await otherTab()
    await act(async () => void (await tab.carryOut(declining)))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText(ENDED)).toBeTruthy()
  })
})

describe('the account page of a tab that is outdated, as a newer version of the app is open in another one', () => {
  const RELOAD_HERE = 'A newer version of Stick Figures is open in another tab. Reload to use your account here.'
  /** Everything on the page that can be pressed or filled in. */
  const offered = () => [...screen.getByRole('main').querySelectorAll('button, input, a')].map(({ textContent }) => textContent)

  it.each<[string, Session, (account: Account) => void]>([
    ['is signed in', 'holds', () => {}],
    ['is signed in, at the code that confirms deleting the account', 'holds', ({ id }) => rememberCodeStep(askedFor(ANNA, Date.now(), id))],
    ['was signed in until the session ended', 'ended', () => {}],
    ['has the question about another account open', { waiting: { id: 'ben', email: BEN } }, () => {}],
  ])('A14: on a device that %s it offers nothing but to reload, as nothing that is done there could be stored', async (_, session, before) => {
    const { network, account } = await signedInAs(ANNA)
    await deviceStore().carryOut(withSession(session))
    before(account)
    open('/account')
    await network.atRest()
    network.requests.length = 0

    await act(async () => void (await newerVersion()))

    expect(await screen.findByText(RELOAD_HERE)).toBeTruthy()
    await waitFor(() => expect(document.querySelector('[role$=dialog]')).toBeNull())
    expect(offered()).toEqual(['Reload'])
    expect(page()).not.toContain(ANNA)
    expect(network.requests).toEqual([])
  })

  it('A14: it says so too in a tab that is outdated from its start, and its button reloads the page', async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    await newerVersion()
    await startAgain()
    open('/account')

    expect(screen.getByText(RELOAD_HERE)).toBeTruthy()
    expect(offered()).toEqual(['Reload'])
    await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Reload' }))
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('signing in with a code for an address in other letters', () => {
  it('A9: the same account in upper case is the same account: nothing is asked', async () => {
    const { server } = await annasSessionEnded()
    await sendCode('ANNA@example.com')
    await field('Code')
    await enterCode(server.codeNow(ANNA) ?? '')
    expect(await screen.findByText('All synced')).toBeTruthy()
    expect(screen.getByText(ANNA)).toBeTruthy()
  })
})
