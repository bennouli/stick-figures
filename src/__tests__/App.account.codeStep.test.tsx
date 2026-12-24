import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { askedFor, rememberCodeStep } from '../account/codeStep'
import { declining, hearing, removingData } from '../account/decision'
import { freshIds } from '../account/freshIds'
import type { DeviceStep, Session } from '../store/device'
import { deviceStore } from '../store/deviceStore'
import { connectedNow, enterCode, field, saveOwn, sendCode, signedInAs } from '../test/account'
import { aMoment, open, tap } from '../test/app'
import { withSession } from '../test/sync'
import { behindTab, heardFrom, otherTab, shownAgain, storesNothing, unheardIn } from '../test/tabs'

// A code that was asked for on a device goes with the account the device was connected to (rule A14).
// alphaTab does not run in jsdom: the notation is left out.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => import('../test/EditorWithChanges'))

afterEach(() => vi.restoreAllMocks())

const ANNA = 'anna@example.com'
const BEN = { id: 'ben', email: 'ben@example.com' }
/** What the device has stored of a code step. null: nothing, so no address either. */
const storedStep = () => localStorage.getItem('stick-figures.account.code-step')

/** Anna's device with what it knows of its session, and the app open on it. */
async function annasDevice(session: Session, at = '/account') {
  const device = await signedInAs(ANNA)
  await deviceStore().carryOut(withSession(session))
  const app = open(at)
  await device.network.atRest()
  return { ...device, app }
}

/** The page asks for an address, and nothing is left of the code that was asked for. */
async function expectNoStep() {
  expect(await field('Email address')).toBeTruthy()
  await act(aMoment)
  expect(screen.queryByLabelText('Code')).toBeNull()
  expect(screen.getByRole('main').textContent).not.toContain(ANNA)
  expect(storedStep()).toBeNull()
}

/** The step that this device is at for Anna, as if she had just asked for a code. */
const remember = (deleting?: string) => rememberCodeStep(askedFor(ANNA, Date.now(), deleting))

describe('a code that was asked for on a device whose account goes', () => {
  describe('and whose answer arrives after that', () => {
    /** Another tab that removes the account's data: this one hears of it, or is asleep. */
    async function removingTab(hears: boolean) {
      const tab = await otherTab()
      const remove = (other: typeof tab) => other.carryOut(removingData(0))
      return async () => void (await (hears ? remove(tab) : unheardIn(tab, remove)))
    }
    const HEARS: Array<[string, boolean]> = [
      ['hears of it', true],
      ['is asleep', false],
    ]

    it.each(HEARS)('A14: the step after asking for a code is not stored, in a tab that %s', async (_, hears) => {
      const { network } = await annasDevice('ended')
      network.whileNextIsOnItsWay(await removingTab(hears))
      await sendCode(ANNA)
      await network.atRest()
      expect(network.requests).toContain('POST /api/auth/email-otp/send-verification-otp')
      expect(storedStep()).toBeNull()
    })

    it.each(HEARS)('A14: the step after asking for a new code is not stored, in a tab that %s', async (_, hears) => {
      const { network } = await annasDevice('ended')
      await sendCode(ANNA)
      await field('Code')
      const remove = await removingTab(hears)
      network.whileNextIsOnItsWay(async () => {
        await remove()
        // What the tab that removes the data does with the step that is stored.
        localStorage.removeItem('stick-figures.account.code-step')
      })
      await tap('Send a new code')
      await network.atRest()
      expect(storedStep()).toBeNull()
    })

    it.each(HEARS)('A14: the step after a wrong code is not stored again, in a tab that %s', async (_, hears) => {
      const { network, server } = await annasDevice('ended')
      await sendCode(ANNA)
      await field('Code')
      const remove = await removingTab(hears)
      network.whileNextIsOnItsWay(async () => {
        await remove()
        localStorage.removeItem('stick-figures.account.code-step')
      })
      await enterCode(server.codeNow(ANNA) === '111111' ? '222222' : '111111')
      await network.atRest()
      expect(storedStep()).toBeNull()
    })

    it.each(HEARS)('A14: the right code does not bring the account back to the device, and its new session is ended, in a tab that %s', async (_, hears) => {
      const { network, server } = await annasDevice('ended')
      await sendCode(ANNA)
      await field('Code')
      network.whileNextIsOnItsWay(await removingTab(hears))
      await enterCode(server.codeNow(ANNA) ?? '')
      await network.atRest()
      const tab = await otherTab()
      expect(tab.connected()).toBeUndefined()
      expect(tab.records().size).toBe(0)
      expect(await (await fetch('/api/auth/get-session')).json()).toBeNull()
    })

    it('A14: nor is it when the device could not say any more whether something was removed', async () => {
      const { network } = await annasDevice('ended')
      network.whileNextIsOnItsWay(() => storesNothing())
      await sendCode(ANNA)
      await network.atRest()
      expect(storedStep()).toBeNull()
    })
  })

  it('A14: is forgotten with the data that the user removes from the device, on the page and in storage', async () => {
    await annasDevice('ended')
    await sendCode(ANNA)
    await field('Code')
    await tap('Remove from this device')

    await waitFor(() => expect(connectedNow()).toBeUndefined())
    await expectNoStep()
  })

  it('A14: is forgotten when the user signs out', async () => {
    await annasDevice('holds')
    remember()
    await tap('Sign out')
    await waitFor(() => expect(connectedNow()).toBeUndefined())
    await expectNoStep()
  })

  it('A10: is forgotten when another account takes the device over', async () => {
    await annasDevice({ waiting: BEN })
    remember()
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove and sign in' }))
    await waitFor(() => expect(connectedNow()).toMatchObject({ email: BEN.email }))
    expect(storedStep()).toBeNull()
  })

  it.each<[string, DeviceStep<unknown>]>([
    ['A14: removes the account’s data', removingData(0)],
    ['A17: finds out that the account was deleted', hearing('deleted', freshIds())],
  ])('%s: it is forgotten on this tab’s page when another tab does that', async (_, step) => {
    await annasDevice('ended')
    await sendCode(ANNA)
    await field('Code')
    const tab = await otherTab()
    await tab.carryOut(step)
    await heardFrom(tab)

    // A tab that did not do it goes to the Exercises list, unless the device only forgot the account.
    if (!screen.queryByLabelText('Email address')) await tap('Account', 'link')
    await expectNoStep()
  })

  it('A17: is forgotten with an account that turns out to be deleted while the page is not open', async () => {
    const { server, account, network } = await annasDevice('asked', '/exercises')
    // The run at the start found the session to hold, so the device has asked again since.
    await act(() => deviceStore().carryOut(withSession('asked')))
    remember(account.id)
    server.endSessionsOf(account.id)
    act(() => saveOwn('own-1', 'Made since'))
    await network.atRest()

    expect(connectedNow()).toBeUndefined()
    expect(storedStep()).toBeNull()
  })

  it('A14: is not left on the page of a tab that was asleep while the device went on to another account, whose session has ended too', async () => {
    await annasDevice('ended')
    await sendCode(ANNA)
    await field('Code')
    await behindTab((tab) => void tab.carryOut(({ remembered }) => ({ changes: [], remembered: { ...remembered, connected: { account: BEN.id, email: BEN.email, session: 'ended' } }, answer: undefined })))
    await shownAgain()

    expect((await field('Email address')).value).toBe(BEN.email)
    await expectNoStep()
  })
})

describe('a code that was asked for on a device that stays connected', () => {
  it('A14: stays when the data could not be removed', async () => {
    const { network } = await annasDevice('ended')
    await sendCode(ANNA)
    await field('Code')
    await network.atRest()
    storesNothing()
    await tap('Remove from this device')

    await screen.findByText(/could not be removed from this device/)
    expect(storedStep()).toContain(ANNA)
  })

  it('A10: stays when an account that waited is turned away: the device is connected to the same account as before', async () => {
    await annasDevice({ waiting: BEN })
    remember()
    await act(() => deviceStore().carryOut(declining))
    expect((await field('Code')).value).toBe('')
    expect(storedStep()).toContain(ANNA)
  })

  it('A9: signs in with it as before', async () => {
    const { server } = await annasDevice('ended')
    await sendCode(ANNA)
    await field('Code')
    await enterCode(server.codeNow(ANNA) ?? '')
    await waitFor(() => expect(connectedNow()).toMatchObject({ email: ANNA, session: 'holds' }))
  })

  it('P3: on a device without an account it is no account’s, and stays through what another tab does', async () => {
    const tab = await otherTab()
    open('/account')
    remember()
    saveOwn('own-1', 'Made without an account', tab)
    await heardFrom(tab)
    expect(storedStep()).toContain(ANNA)
  })
})
