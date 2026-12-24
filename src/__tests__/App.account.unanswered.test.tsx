import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { askedFor, rememberCodeStep } from '../account/codeStep'
import { connecting, removingAccountData } from '../store/device'
import { deviceStore } from '../store/deviceStore'
import { comesToTheFront, connectedNow, enterCode, field, type Network, saveOwn, sendCode, signedInAs, visiting } from '../test/account'
import { aMoment, notices, open, tap } from '../test/app'
import { withSession } from '../test/sync'
import { otherTab } from '../test/tabs'

// A code that was entered, and whose answer never reached the device: the server may have signed the browser in.
// alphaTab does not run in jsdom: the notation is left out.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

afterEach(() => vi.restoreAllMocks())

const ANNA = 'anna@example.com'
const NEEDS_NETWORK = 'This needs a network connection.'
const SESSION = 'GET /api/auth/get-session'
const ENTERING = 'POST /api/auth/sign-in/email-otp'
const SIGN_OUT = 'POST /api/auth/sign-out'

const storedStep = () => localStorage.getItem('stick-figures.account.code-step')
const mark = () => localStorage.getItem('stick-figures.account.entering')
const whoIsSignedIn = async () => (await fetch('/api/auth/get-session')).json()
const isRestored = () => void window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))

/** The next answer is lost: the server has done what it was asked, and the browser is told nothing. `offline`: no request after it arrives either. */
const losesTheNextAnswer = (network: Network, { offline = false } = {}) =>
  network.whileNextIsOnItsWay(() => {
    if (offline) network.cut()
    throw new TypeError('Failed to fetch')
  })

/** The app at the code step, of a device nobody is signed in on. The requests so far are not among the network's. */
async function atTheCodeStep(address = ANNA) {
  const { server, network } = visiting()
  const page = open('/account')
  await sendCode(address)
  await field('Code')
  network.requests.length = 0
  return { server, network, page, code: server.codeNow(ANNA) ?? '' }
}

/** The right code was entered, and the network was gone before the answer came. It is there again now, and the app does not know. */
async function unanswered(address?: string) {
  const at = await atTheCodeStep(address)
  losesTheNextAnswer(at.network, { offline: true })
  await enterCode(at.code)
  expect((await screen.findByRole('alert')).textContent).toBe(NEEDS_NETWORK)
  expect(await field('Code')).toBeTruthy()
  await at.network.atRest()
  at.network.mend()
  at.network.requests.length = 0
  return at
}

describe('a code that was entered and got no answer', () => {
  it('A2: the app asks once who is signed in, and goes on as if the code had been answered', async () => {
    saveOwn('own-1', 'My fill')
    const { network, code } = await atTheCodeStep()
    losesTheNextAnswer(network)
    await enterCode(code)

    expect(await screen.findByText(ANNA)).toBeTruthy()
    await network.atRest()
    expect(network.requests.slice(0, 2)).toEqual([ENTERING, SESSION])
    expect(network.requests.filter((request) => request === SESSION)).toHaveLength(1)
    expect(notices()).toEqual(['1 exercise added to your account'])
    expect(storedStep()).toBeNull()
    expect(mark()).toBeNull()
  })

  it.each<[string, (page: ReturnType<typeof open>) => unknown]>([
    ['the app is started again', (page) => page.reload()],
    ['the tab comes to the front', () => act(comesToTheFront)],
    ['the browser shows the page again that it had kept', () => act(isRestored)],
  ])('A2: without a network then, it asks when %s, on whatever page', async (_, back) => {
    const { network, page } = await unanswered()
    await page.goTo('/exercises')
    expect(network.requests).toEqual([])

    await back(page)

    await waitFor(() => expect(connectedNow()).toMatchObject({ email: ANNA, session: 'holds' }))
    await network.atRest()
    expect(network.requests.filter((request) => request === SESSION)).toHaveLength(1)
    expect(storedStep()).toBeNull()
    expect(mark()).toBeNull()
    await page.goTo('/account')
    expect(await screen.findByText(ANNA)).toBeTruthy()
  })

  it('A2: it asks again as long as it gets no answer, and stays at the code step', async () => {
    const { network } = await unanswered()
    network.cut()
    act(comesToTheFront)
    await network.atRest()
    expect(network.requests).toEqual([SESSION])
    expect(await field('Code')).toBeTruthy()

    network.mend()
    act(comesToTheFront)
    expect(await screen.findByText(ANNA)).toBeTruthy()
  })

  it('A2: a code that never reached the server leaves the code step as it is, and nothing is asked a second time', async () => {
    const { network, page, code } = await atTheCodeStep()
    network.cut()
    await enterCode(code)
    await screen.findByText(NEEDS_NETWORK)
    await network.atRest()
    network.mend()
    network.requests.length = 0

    act(comesToTheFront)
    await network.atRest()
    act(comesToTheFront)
    await page.reload()
    await network.atRest()

    expect(network.requests).toEqual([SESSION])
    expect(connectedNow()).toBeUndefined()
    await field('Code')
    await enterCode(code)
    expect(await screen.findByText(ANNA)).toBeTruthy()
  })

  it('A2: pressing Sign in again finds the session, and does not send the code a second time', async () => {
    const { network } = await unanswered()
    await tap('Sign in')
    expect(await screen.findByText(ANNA)).toBeTruthy()
    await network.atRest()
    expect(network.requests).not.toContain(ENTERING)
  })

  it('A2: an address that was typed in capitals is the same address', async () => {
    const { network } = await unanswered('Anna@Example.com')
    act(comesToTheFront)
    await waitFor(() => expect(connectedNow()).toMatchObject({ email: ANNA }))
    await network.atRest()
    expect(network.requests).not.toContain(SIGN_OUT)
  })

  it('A10: on a device that holds another account’s data the question about it is asked, as after any sign-in', async () => {
    const { server, network } = await signedInAs('ben@example.com')
    await deviceStore().carryOut(withSession('ended'))
    open('/account')
    await sendCode(ANNA)
    await field('Code')
    losesTheNextAnswer(network, { offline: true })
    await enterCode(server.codeNow(ANNA) ?? '')
    await screen.findByText(NEEDS_NETWORK)
    await network.atRest()
    network.mend()
    act(comesToTheFront)

    expect((await screen.findByRole('dialog')).textContent).toContain(`Signing in as ${ANNA} removes them from this device.`)
    expect(connectedNow()).toMatchObject({ email: 'ben@example.com', session: { waiting: { email: ANNA } } })
  })

  it.each<[string, () => unknown]>([
    ['its step has expired', () => rememberCodeStep(askedFor(ANNA, Date.now() - 5 * 60 * 1000))],
    ['the user has left its step', () => tap('Use a different address')],
    ['the user has gone on to another address', () => rememberCodeStep(askedFor('ben@example.com', Date.now()))],
    [
      'an account’s data was removed from the device',
      async () => {
        await deviceStore().carryOut(connecting({ id: 'account-1', email: ANNA }))
        await act(async () => void (await deviceStore().carryOut(removingAccountData)))
      },
    ],
  ])('A2: when %s, nobody is signed in: the session is ended, so none is left that the app does not show', async (_, meanwhile) => {
    const { network, page } = await unanswered()
    await meanwhile()
    network.requests.length = 0
    await page.reload()
    await network.atRest()

    expect(network.requests).toEqual([SESSION, SIGN_OUT])
    expect(connectedNow()).toBeUndefined()
    expect(mark()).toBeNull()
    expect(await whoIsSignedIn()).toBeNull()
  })

  it('A2: a session that could not be ended is looked for again', async () => {
    const { network, page } = await unanswered()
    await tap('Use a different address')
    network.whileNextIsOnItsWay(() => network.cut(), SESSION)
    act(comesToTheFront)
    await network.atRest()
    expect(network.requests).toEqual([SESSION, SIGN_OUT])
    network.mend()
    await page.reload()
    await network.atRest()
    expect(await whoIsSignedIn()).toBeNull()
  })

  it('A2: nothing is asked when another tab has signed in since', async () => {
    const { network } = await unanswered()
    const tab = await otherTab()
    await act(async () => void (await tab.carryOut(connecting({ id: 'account-1', email: ANNA }))))
    await network.atRest()
    network.requests.length = 0
    act(comesToTheFront)
    await network.atRest()
    expect(network.requests).not.toContain(SESSION)
    expect(mark()).toBeNull()
  })

  it('A2: nothing is asked while the code is still on its way: its answer says it', async () => {
    const { network, code } = await atTheCodeStep()
    network.whileNextIsOnItsWay(async () => {
      comesToTheFront()
      await aMoment()
    })
    await enterCode(code)
    expect(await screen.findByText(ANNA)).toBeTruthy()
    await network.atRest()
    expect(network.requests).not.toContain(SESSION)
  })

  it('A2: a code that was answered leaves nothing to ask, whatever the answer was', async () => {
    const { network, code } = await atTheCodeStep()
    await enterCode(code === '111111' ? '222222' : '111111')
    await screen.findByText('That code is not right. Check it and try again.')
    act(comesToTheFront)
    await network.atRest()
    expect(network.requests).toEqual([ENTERING])
  })

  it('A16: a code that is entered to delete the account asks nothing: the page shows the session already', async () => {
    const { network, account } = await signedInAs(ANNA)
    rememberCodeStep(askedFor(ANNA, Date.now(), account.id))
    open('/account')
    await network.atRest()
    network.requests.length = 0
    losesTheNextAnswer(network)
    await userEvent.type(await field('Code'), '123456')
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete account' }))
    expect(await screen.findByText(NEEDS_NETWORK)).toBeTruthy()
    await network.atRest()
    expect(network.requests).toEqual([ENTERING])
    expect(mark()).toBeNull()
  })

  it('A14: what the device keeps of it names nobody', async () => {
    await unanswered()
    expect(mark()).toBe('true')
  })
})
