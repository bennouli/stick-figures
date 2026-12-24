import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { signOut, takeOver } from '../account/account'
import { takingOver } from '../account/decision'
import { connecting, type DeviceStep, removingAccountData } from '../store/device'
import { type DeviceStore, deviceStore } from '../store/deviceStore'
import { changingUserSetting, userSettings } from '../store/userSettings'
import { browserIs, connectedNow, type Network, networkIsBack, online, saveOwn, signedInAs, signInOnThePage } from '../test/account'
import { aMoment, notices, open, tap } from '../test/app'
import { engine, resetEngine } from '../test/metronomeEngine'
import { own, routine, store, stored, storedOwn, whenStored } from '../test/routines'
import { deleteAccount as deleteFrom } from '../test/signIn.contract'
import { withSession } from '../test/sync'
import { create, edit, pull, push } from '../test/sync.contract'
import { behindTab, heardFrom, inIndexedDB, otherTab, storesNothing } from '../test/tabs'

// Signing out and removing an account's data from the device, and what the other open tabs do then. alphaTab
// does not run in jsdom: the notation is left out, the editor is one that always has unsaved changes, and
// the metronome's engine makes no sound.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => import('../test/EditorWithChanges'))
vi.mock('../audio/metronome', async (original) => ({
  ...(await original<typeof import('../audio/metronome')>()),
  Metronome: (await import('../test/metronomeEngine')).SilentEngine,
}))

beforeEach(resetEngine)
afterEach(() => vi.restoreAllMocks())

const ANNA = 'anna@example.com'
const NEEDS_NETWORK = 'Signing out needs a network connection.'
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const warning = () => screen.findByRole('alertdialog')
const answer = async (name: string) => userEvent.click(within(await warning()).getByRole('button', { name }))
const said = () => screen.queryByRole('alert')?.textContent ?? null
const whoIsSignedIn = async () => (await fetch('/api/auth/get-session')).json()

/**
 * The app on Anna's device: an exercise and a routine that are synced, the editor's settings changed, and so
 * many changes that were never sent, for which the network is cut. The app is at `at`.
 */
async function annasDevice({ unsent = 0, at = '/account', strict }: { unsent?: number; at?: string; strict?: boolean } = {}) {
  const device = await signedInAs(ANNA)
  await push(device.elsewhere, [
    create('exercise', 'own-0', own('own-0', 'My fill')),
    create('routine', 'r1', routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'own-0', tempo: 60 }, { id: 'i2', exerciseId: 'shuffle', tempo: 70 })),
    create('settings', 'user', { autofill: false, voices: 'separate' }),
  ])
  const app = open('/account', { strict })
  await device.network.atRest()
  if (unsent > 0) device.network.cut()
  for (let made = 1; made <= unsent; made++) saveOwn(`own-${made}`, `Never sent ${made}`)
  await device.network.atRest()
  if (at !== '/account') await app.goTo(at)
  device.network.requests.length = 0
  return { ...device, app }
}

/** Nothing of the account is left on the device, which knows only that an account's data was removed from it. */
async function expectNothingLeft() {
  const { records, meta } = await inIndexedDB()
  expect(records).toEqual([])
  expect([...meta.keys()]).toEqual(['arrival', 'removals'])
  expect(connectedNow()).toBeUndefined()
  expect(userSettings(deviceStore().records())).toEqual({ autofill: true, voices: 'single' })
}

describe('signing out', () => {
  it('A14: ends the session and removes everything of the account from the device: the page asks to sign in again', async () => {
    const { network, elsewhere } = await annasDevice()
    expect(userSettings(deviceStore().records())).toEqual({ autofill: false, voices: 'separate' })
    await tap('Sign out')

    expect(await screen.findByLabelText('Email address')).toBeTruthy()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await network.atRest()
    await expectNothingLeft()
    expect(network.requests).toEqual(['POST /api/auth/sign-out'])
    expect(await whoIsSignedIn()).toBeNull()
    // The account keeps what reached it.
    expect((await pull(elsewhere)).live).toHaveLength(3)
  })

  it('A14: a tab that has not heard that another one removed the account ends the session nonetheless', async () => {
    const { app, network } = await annasDevice()
    const tab = await behindTab((other) => void other.carryOut(removingAccountData))
    expect(connectedNow()).toMatchObject({ email: ANNA })
    await tap('Sign out')
    await heardFrom(tab)

    // The other tab removed it, so this one goes back to the Exercises list like every other.
    await waitFor(() => expect(app.path()).toBe('/exercises'))
    await network.atRest()
    expect(network.requests).toEqual(['POST /api/auth/sign-out'])
    expect(said()).toBeNull()
    await expectNothingLeft()
  })

  it('A14: the exercises that ship with the app remain, and so do the device settings', async () => {
    localStorage.setItem('stick-figures.metronome', JSON.stringify({ bpm: 123 }))
    localStorage.setItem('stick-figures.analytics-consent', 'denied')
    await annasDevice()
    const before = { ...localStorage }
    await tap('Sign out')
    await screen.findByLabelText('Email address')

    // All that is added is how often something was removed.
    expect({ ...localStorage }).toEqual({ ...before, 'stick-figures.removals': '1' })
    await tap('Exercises', 'link')
    expect(await screen.findByText('Shuffle')).toBeTruthy()
    expect(screen.queryByText('My fill')).toBeNull()
  })

  it('A14: the header’s tabs forget the addresses of what is gone', async () => {
    const { app } = await annasDevice({ at: '/routines/r1' })
    await app.goTo('/exercises/own-0')
    await tap('Account', 'link')
    await tap('Sign out')
    await screen.findByLabelText('Email address')
    expect(app.path()).toBe('/account')

    await tap('Routines', 'link')
    expect(app.path()).toBe('/routines')
    await tap('Exercises', 'link')
    expect(app.path()).toBe('/exercises')
  })

  it('A12: without a network the button is disabled and a line says why, until the network is back', async () => {
    await annasDevice()
    expect(screen.queryByText(NEEDS_NETWORK)).toBeNull()

    browserIs('offline')
    expect(button('Sign out').disabled).toBe(true)
    expect(screen.getByText(NEEDS_NETWORK)).toBeTruthy()

    browserIs('online')
    expect(button('Sign out').disabled).toBe(false)
    expect(screen.queryByText(NEEDS_NETWORK)).toBeNull()
  })

  it.each<[string, (network: Network) => void, string]>([
    ['gets no answer', (network) => network.cut(), NEEDS_NETWORK],
    ['is refused, as sign-in is not set up', (network) => network.answerWith(503, { error: 'auth-not-configured' }), 'You were not signed out. Try again later.'],
    ['finds a server that could not end the session', (network) => network.answerWith(500, { error: 'server-error' }), 'You were not signed out. Try again later.'],
    ['finds a server that says so in the words of its library', (network) => network.answerWith(500, { code: 'FAILED_TO_DELETE_SESSION', message: 'Failed' }), 'You were not signed out. Try again later.'],
  ])('A12: when the request %s, nothing is removed and the page says why', async (_, breaks, text) => {
    const { network } = await annasDevice()
    const before = await inIndexedDB()
    breaks(network)
    await tap('Sign out')

    await waitFor(() => expect(said()).toBe(text))
    await network.atRest()
    expect(await inIndexedDB()).toEqual(before)
    expect(screen.getByText(ANNA)).toBeTruthy()

    network.mend()
    await tap('Sign out')
    expect(await screen.findByLabelText('Email address')).toBeTruthy()
  })

  it('A13: with changes that were never sent it warns first and says how many there are: Cancel changes nothing', async () => {
    const { network } = await annasDevice({ unsent: 3 })
    const before = await inIndexedDB()
    await tap('Sign out')
    expect((await warning()).textContent).toContain('3 changes on this device were never sent to your account. If you sign out now, they are lost.')

    await answer('Cancel')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(network.requests).toEqual([])
    expect(await inIndexedDB()).toEqual(before)
    expect(screen.getByText(ANNA)).toBeTruthy()
  })

  it('A13: “Sign out anyway” signs out, and the changes are gone', async () => {
    const { network } = await annasDevice({ unsent: 3 })
    await tap('Sign out')
    network.mend()
    await answer('Sign out anyway')

    expect(await screen.findByLabelText('Email address')).toBeTruthy()
    await network.atRest()
    await expectNothingLeft()
  })

  it('A12: “Sign out anyway” without an answer closes the warning, says why, and removes nothing', async () => {
    await annasDevice({ unsent: 3 })
    const before = await inIndexedDB()
    await tap('Sign out')
    await answer('Sign out anyway')

    await waitFor(() => expect(said()).toBe(NEEDS_NETWORK))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(await inIndexedDB()).toEqual(before)
  })

  it('A13: the number counts unsent changes and swaps together, and neither the settings nor Keep running', async () => {
    const { network, elsewhere } = await annasDevice()
    const { cursor } = await pull(elsewhere)
    await push(elsewhere, [edit('exercise', 'own-0', cursor, own('own-0', 'Edited elsewhere'))])
    act(() => saveOwn('own-0', 'Edited here'))
    await screen.findByText(/has a version on this device/)
    await network.atRest()
    network.cut()
    act(() => {
      saveOwn('own-1', 'Never sent')
      deviceStore().change(changingUserSetting('autofill', true, 2000))
    })
    await screen.findByText('1 change not sent yet')

    await tap('Sign out')
    expect((await warning()).textContent).toContain('2 changes on this device were never sent')
  })

  it('A13: the warning closes by itself when the changes are sent after all: nothing would be lost any more', async () => {
    const { network } = await annasDevice({ unsent: 1 })
    await tap('Sign out')
    await warning()
    network.mend()
    networkIsBack()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(await screen.findByText('All synced')).toBeTruthy()
    expect(connectedNow()).toMatchObject({ email: ANNA })
  })

  it('A13: a warning that has closed because everything was sent does not open again by itself when something is saved later', async () => {
    const { network } = await annasDevice({ unsent: 1 })
    await tap('Sign out')
    await warning()
    network.mend()
    networkIsBack()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    await network.atRest()

    network.cut()
    const tab = await otherTab()
    saveOwn('own-9', 'Saved later', tab)
    await heardFrom(tab)
    expect(await screen.findByText('1 change not sent yet')).toBeTruthy()
    await aMoment()
    expect(screen.queryByRole('alertdialog')).toBeNull()

    await tap('Sign out')
    expect((await warning()).textContent).toContain('1 change on this device was never sent')
  })

  it('A8: a run that finds no session because the user is signing out says nothing of an ended session', async () => {
    const { network } = await annasDevice()
    network.whileNextIsOnItsWay(async () => {
      networkIsBack()
      await new Promise((resolve) => void setTimeout(resolve, 50))
    })
    await tap('Sign out')

    expect(await screen.findByLabelText('Email address')).toBeTruthy()
    await network.atRest()
    await aMoment()
    expect(network.requests).toEqual(['POST /api/auth/sign-out', 'GET /api/sync'])
    expect(notices()).toEqual([])
    await expectNothingLeft()
  })

  it.each<[string, number, () => Promise<DeviceStore>]>([
    ['in this tab', 0, async () => deviceStore()],
    ['in another tab', 0, otherTab],
    ['in this tab, after a warning of one', 1, async () => deviceStore()],
  ])('A13: a save that is made %s while the request is on its way is not lost: nothing is removed, and the session has ended', async (_, unsent, there) => {
    const { network } = await annasDevice({ unsent })
    const tab = await there()
    network.mend()
    network.whileNextIsOnItsWay(async () => {
      saveOwn('own-9', 'Saved meanwhile', tab)
      await tab.settled()
    })
    await tap('Sign out')
    if (unsent > 0) await answer('Sign out anyway')

    expect(await screen.findByText('Your session has ended. Everything on this device is still here.')).toBeTruthy()
    await network.atRest()
    expect(storedOwn().map(({ exercise }) => exercise.title)).toContain('Saved meanwhile')
    expect(storedOwn()).toHaveLength(2 + unsent)
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'ended' })
    expect(await whoIsSignedIn()).toBeNull()
    // The two ways on: signing in again, and removing after a warning with the new number.
    expect(screen.getByLabelText<HTMLInputElement>('Email address').value).toBe(ANNA)
    await tap('Remove from this device')
    expect((await warning()).textContent).toContain(`${unsent + 1} change${unsent ? 's' : ''} on this device`)
  })

  it('A13: signing in again after that sends what was saved meanwhile', async () => {
    const { network, server, elsewhere } = await annasDevice()
    network.whileNextIsOnItsWay(async () => {
      saveOwn('own-9', 'Saved meanwhile')
      await deviceStore().settled()
    })
    await tap('Sign out')
    await screen.findByText(/^Your session has ended. Everything/)
    await signInOnThePage(server, ANNA)
    expect(await screen.findByText('All synced')).toBeTruthy()
    await network.atRest()
    expect((await pull(elsewhere)).live).toContainEqual(['exercise', 'own-9'])
  })

  it('A14: a tab whose user has left the account page meanwhile goes back to the Exercises list like any other', async () => {
    const { network, app } = await annasDevice()
    let goOn = () => {}
    network.whileNextIsOnItsWay(() => new Promise<void>((resolve) => void (goOn = resolve)))
    await tap('Sign out')
    await app.goTo('/editor/own-0')
    await screen.findByText('The editor, with unsaved changes')

    goOn()

    expect(await screen.findByText('Shuffle')).toBeTruthy()
    expect(app.path()).toBe('/exercises')
    expect(screen.queryByText(/The editor|Leave without saving/)).toBeNull()
  })
})

describe('signing out while it is not known what came of a request to delete the account', () => {
  /** Anna's device, which has asked for her account to be deleted and got no answer. `gone`: the server did as it was asked. */
  async function asked({ gone, unsent }: { gone: boolean; unsent?: number }) {
    const device = await annasDevice({ unsent })
    await act(() => deviceStore().carryOut(withSession('asked')))
    if (gone) await deleteFrom(device.server.signedIn(ANNA).browser)
    device.network.mend()
    return device
  }
  const DELETED = 'Your account was deleted. Your exercises and routines are still on this device.'
  const shownNow = () => storedOwn().map(({ exercise }) => exercise.title)

  it('A19: the account is gone: the device forgets it, says so once and keeps everything, and nothing is signed out', async () => {
    const { network } = await asked({ gone: true })
    await tap('Sign out')

    expect(await screen.findByText(/An account keeps/)).toBeTruthy()
    await network.atRest()
    expect(network.requests).toEqual(['GET /api/auth/get-session'])
    expect(notices()).toEqual([DELETED])
    expect(connectedNow()).toBeUndefined()
    expect(shownNow()).toEqual(['My fill'])
    expect(stored().map(({ name }) => name)).toEqual(['Warm-up'])
    expect(userSettings(deviceStore().records())).toEqual({ autofill: false, voices: 'separate' })
    expect([...(await inIndexedDB()).meta.keys()]).toEqual(['arrival'])
  })

  it('A19: the account is gone: signing out has done all it was to do, and does not count as failed', async () => {
    await asked({ gone: true })
    expect(await act(() => signOut(0))).toEqual({ ok: true })
  })

  it('A19: the account is gone, and the user was warned of a change that was never sent: it stays, too', async () => {
    await asked({ gone: true, unsent: 1 })
    await tap('Sign out')
    await answer('Sign out anyway')

    expect(await screen.findByText(/An account keeps/)).toBeTruthy()
    expect(shownNow()).toEqual(['My fill', 'Never sent 1'])
  })

  it('A19: the request never arrived: signing out goes on as always', async () => {
    const { network } = await asked({ gone: false })
    await tap('Sign out')

    expect(await screen.findByText(/An account keeps/)).toBeTruthy()
    await network.atRest()
    await expectNothingLeft()
    expect(notices()).toEqual([])
    expect(network.requests).toEqual(['GET /api/auth/get-session', 'POST /api/auth/sign-out'])
  })

  it('A19: another tab learns that the request never arrived while this one asks: signing out goes on', async () => {
    const { network } = await asked({ gone: false })
    network.whileNextIsOnItsWay(() => deviceStore().carryOut(withSession('missed')))
    await tap('Sign out')

    expect(await screen.findByText(/An account keeps/)).toBeTruthy()
    await network.atRest()
    await expectNothingLeft()
  })

  it('A19: without an answer nothing is signed out and nothing removed, and the page says what it says without a network', async () => {
    const { network } = await asked({ gone: true })
    network.cut()
    const before = await inIndexedDB()
    await tap('Sign out')

    await waitFor(() => expect(said()).toBe(NEEDS_NETWORK))
    await network.atRest()
    expect(network.requests).toEqual(['GET /api/auth/get-session'])
    expect(await inIndexedDB()).toEqual(before)
    expect(connectedNow()).toMatchObject({ session: 'asked' })

    network.mend()
    await tap('Sign out')
    expect(await screen.findByText(/An account keeps/)).toBeTruthy()
    expect(shownNow()).toEqual(['My fill'])
  })

  it('A10: another account is signed in: its question is asked, and nothing is signed out', async () => {
    const { server } = await asked({ gone: true })
    const network = online(server.signedIn('ben@example.com').browser)
    await tap('Sign out')

    expect((await screen.findByRole('dialog')).textContent).toContain('Signing in as ben@example.com removes them from this device.')
    await network.atRest()
    expect(network.requests).toEqual(['GET /api/auth/get-session'])
    expect(shownNow()).toEqual(['My fill'])
    expect(await whoIsSignedIn()).toMatchObject({ user: { email: 'ben@example.com' } })
  })

  it('A18: the address is signed in to its next account: what the device holds is added to that one, and nothing is signed out', async () => {
    const { server, account } = await asked({ gone: true })
    const network = online(server.signedIn(ANNA).browser)
    await tap('Sign out')

    expect(await screen.findByText('1 exercise and 1 routine added to your account')).toBeTruthy()
    await network.atRest()
    expect(notices()).not.toContain(DELETED)
    expect(network.requests).not.toContain('POST /api/auth/sign-out')
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'holds' })
    expect(connectedNow()?.account).not.toBe(account.id)
    expect(shownNow()).toEqual(['My fill'])
  })

  it('A19: a tab that has not heard that another one asked finds it out nonetheless', async () => {
    const { server, network } = await annasDevice()
    const tab = await behindTab((other) => void other.carryOut(withSession('asked')))
    await deleteFrom(server.signedIn(ANNA).browser)
    expect(connectedNow()).toMatchObject({ session: 'holds' })
    await tap('Sign out')
    await heardFrom(tab)

    expect(await screen.findByText(/An account keeps/)).toBeTruthy()
    expect(network.requests).toEqual(['GET /api/auth/get-session'])
    expect(shownNow()).toEqual(['My fill'])
  })

  it.each([
    ['the account is gone', true, 'Your account was deleted, but this device could not store that. Open the app again.'],
    ['its session holds', false, 'You were not signed out. Try again later.'],
  ])('A19: a device that cannot store that %s signs nothing out and says so', async (_, gone, text) => {
    const { network } = await asked({ gone })
    network.whileNextIsOnItsWay(storesNothing)
    await tap('Sign out')

    await waitFor(() => expect(said()).toBe(text))
    expect(network.requests).toEqual(['GET /api/auth/get-session'])
    expect(shownNow()).toEqual(['My fill'])
  })
})

describe('removing the account’s data from a device whose session has ended', () => {
  const ended = async (unsent = 0) => {
    const device = await annasDevice({ unsent })
    await act(() => deviceStore().carryOut(withSession('ended')))
    // It asks the server for nothing, so it needs none.
    device.network.cut()
    browserIs('offline')
    return device
  }

  it('P5: does to the device what signing out does, without asking the server', async () => {
    const { network } = await ended()
    await tap('Remove from this device')

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove from this device' })).toBeNull())
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByText(/An account keeps/)).toBeTruthy()
    await network.atRest()
    await expectNothingLeft()
    expect(network.requests).toEqual([])
  })

  it('P5: warns first of changes that were never sent, like signing out', async () => {
    await ended(3)
    const before = await inIndexedDB()
    await tap('Remove from this device')
    expect((await warning()).textContent).toContain('3 changes on this device were never sent to your account. If you remove them now, they are lost.')
    await answer('Cancel')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(await inIndexedDB()).toEqual(before)

    await tap('Remove from this device')
    await answer('Remove anyway')
    await waitFor(() => expect(connectedNow()).toBeUndefined())
    await whenStored()
    await expectNothingLeft()
  })
})

describe('a change that this tab has not heard of when the data is about to be removed', () => {
  /** Another tab has saved an exercise, and this one was asleep. */
  const savedUnheard = (id = 'own-9') => behindTab((tab) => saveOwn(id, 'Saved unheard', tab))

  it('P5: nothing is removed, and the warning asks again with the new number', async () => {
    const { network } = await annasDevice()
    await act(() => deviceStore().carryOut(withSession('ended')))
    network.requests.length = 0
    await savedUnheard()
    await tap('Remove from this device')

    expect((await warning()).textContent).toContain('1 change on this device was never sent to your account.')
    expect(storedOwn()).toHaveLength(2)

    await savedUnheard('own-10')
    await answer('Remove anyway')
    await waitFor(async () => expect((await warning()).textContent).toContain('2 changes on this device were never sent to your account.'))
    expect(storedOwn()).toHaveLength(3)

    await answer('Remove anyway')
    await waitFor(() => expect(connectedNow()).toBeUndefined())
    await whenStored()
    await expectNothingLeft()
  })

  it('A10: nothing is removed, and the question says the new number', async () => {
    const { server } = await annasDevice()
    const { account: ben } = server.signedIn('ben@example.com')
    await act(() => deviceStore().carryOut(withSession({ waiting: ben })))
    const question = await screen.findByRole('dialog')
    expect(question.textContent).not.toContain('never sent')
    await savedUnheard()
    await tap('Remove and sign in')

    await waitFor(() => expect(question.textContent).toContain('1 change was never sent and will be lost.'))
    expect(connectedNow()).toMatchObject({ email: ANNA, session: { waiting: ben } })
    expect(storedOwn()).toHaveLength(2)

    await tap('Remove and sign in')
    await waitFor(() => expect(connectedNow()).toMatchObject({ email: 'ben@example.com' }))
    expect(storedOwn()).toEqual([])
  })

  it('A14: a tab whose removal came to nothing follows another tab', async () => {
    const { app } = await annasDevice()
    await act(() => deviceStore().carryOut(withSession('ended')))
    await savedUnheard()
    await tap('Remove from this device')
    await warning()
    const tab = await otherTab()
    await tab.carryOut(removingAccountData)
    await heardFrom(tab)
    await waitFor(() => expect(app.path()).toBe('/exercises'))
  })
})

describe('a removal that cannot be stored', () => {
  const NOT_REMOVED = 'Your exercises and routines could not be removed from this device. Open the app again and remove them here.'
  /** What IndexedDB holds, read past what `storesNothing` does. */
  const reallyStored = () => {
    vi.restoreAllMocks()
    return inIndexedDB()
  }

  it('A14: signing out says that the exercises are still there, and the app opened again finds the session ended and offers to remove them', async () => {
    const { app, network } = await annasDevice()
    network.whileNextIsOnItsWay(storesNothing)
    await tap('Sign out')

    await waitFor(() => expect(said()).toBe('You are signed out, but your exercises and routines could not be removed from this device. Open the app again and remove them here.'))
    expect((await reallyStored()).records).toHaveLength(3)
    expect(await whoIsSignedIn()).toBeNull()

    await app.reload()
    expect(await screen.findByText('Your session has ended. Everything on this device is still here.')).toBeTruthy()
    await tap('Remove from this device')
    await waitFor(() => expect(connectedNow()).toBeUndefined())
    await whenStored()
    await expectNothingLeft()
  })

  it('A14: a device that finds out before it asks signs nobody out: nothing reaches the server, the page says so, and signing out works once the app is opened again', async () => {
    const { app, network } = await annasDevice()
    storesNothing()
    await tap('Sign out')

    await waitFor(() => expect(said()).toBe('You were not signed out: your exercises and routines could not be removed from this device. Open the app again and sign out then.'))
    expect(network.requests).toEqual([])
    expect(await whoIsSignedIn()).toMatchObject({ user: { email: ANNA } })
    expect((await reallyStored()).records).toHaveLength(3)

    await app.reload()
    await tap('Sign out')
    expect(await screen.findByLabelText('Email address')).toBeTruthy()
    await whenStored()
    await expectNothingLeft()
  })

  it('P5: removing from the device says so, and does it once the app is opened again', async () => {
    const { app } = await annasDevice()
    await act(() => deviceStore().carryOut(withSession('ended')))
    expect(said()).toBeNull()
    storesNothing()
    await tap('Remove from this device')

    await waitFor(() => expect(screen.getAllByRole('alert').map(({ textContent }) => textContent)).toContain(NOT_REMOVED))
    expect((await reallyStored()).records).toHaveLength(3)

    await app.reload()
    await tap('Remove from this device')
    await waitFor(() => expect(connectedNow()).toBeUndefined())
  })

  it('A10: letting another account take the device over says so in the question, which is there again when the app is opened again', async () => {
    const { app, server } = await annasDevice()
    const { account: ben } = server.signedIn('ben@example.com')
    await act(() => deviceStore().carryOut(withSession({ waiting: ben })))
    await screen.findByRole('dialog')
    storesNothing()
    await tap('Remove and sign in')

    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe(NOT_REMOVED))
    expect((await reallyStored()).records).toHaveLength(3)

    await app.reload()
    await tap('Remove and sign in')
    await waitFor(() => expect(connectedNow()).toMatchObject({ email: 'ben@example.com' }))
  })
})

describe('the other open tabs when an account’s data goes from the device', () => {
  /** Another tab of the browser carries out what `step` says, and this tab hears of it. */
  const elsewhereInTheBrowser = async (step: DeviceStep<unknown>) => {
    const tab = await otherTab()
    await tab.carryOut(step)
    await heardFrom(tab)
  }

  it.each([
    ['the editor', '/editor/own-0', () => screen.findByText('The editor, with unsaved changes')],
    ['a routine’s read view', '/routines/r1', () => screen.findByRole('button', { name: 'Practise' })],
    ['the metronome', '/metronome', () => screen.findByRole('link', { name: 'Metronome', current: 'page' })],
    ['the account page', '/account', () => screen.findByText(ANNA)],
  ])('A14: a tab that shows %s goes back to the Exercises list', async (_, at, shown) => {
    const { app } = await annasDevice({ at })
    await shown()

    await elsewhereInTheBrowser(removingAccountData)

    await waitFor(() => expect(app.path()).toBe('/exercises'))
    expect(await screen.findByText('Shuffle')).toBeTruthy()
    expect(screen.queryByText(/My fill|Leave without saving|The editor/)).toBeNull()
    expect(storedOwn()).toEqual([])
  })

  it.each([
    ['', false],
    [', in strict mode', true],
  ])('A14: an edit state with unsaved changes is closed without a question and without saving%s', async (_, strict) => {
    const { app } = await annasDevice({ at: '/routines/r1/edit', strict })
    await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ', changed')

    await elsewhereInTheBrowser(removingAccountData)

    expect(await screen.findByText('Shuffle')).toBeTruthy()
    expect(app.path()).toBe('/exercises')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(stored()).toEqual([])
    expect((await inIndexedDB()).records).toEqual([])
    // Back leads past the address of what is gone.
    await app.back()
    expect(app.path()).toBe('/account')
  })

  it('A14: a practice is ended, and its metronome is silent', async () => {
    const { app } = await annasDevice({ at: '/routines/r1/practise' })
    await tap('Click')
    expect(engine.running).toBe(true)

    await elsewhereInTheBrowser(removingAccountData)

    expect(await screen.findByText('Shuffle')).toBeTruthy()
    expect(app.path()).toBe('/exercises')
    expect(engine.running).toBe(false)
    expect(screen.getByRole('link', { name: 'Account' })).toBeTruthy()
  })

  it('A14: the same happens when the question of another account is confirmed in another tab', async () => {
    const { app } = await annasDevice({ at: '/routines/r1/edit' })
    await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ', changed')
    await act(() => deviceStore().carryOut(withSession({ waiting: { id: 'ben', email: 'ben@example.com' } })))
    expect(app.path()).toBe('/routines/r1/edit')

    await elsewhereInTheBrowser(takingOver(0))

    await waitFor(() => expect(app.path()).toBe('/exercises'))
    expect(connectedNow()).toMatchObject({ email: 'ben@example.com' })
    expect(storedOwn()).toEqual([])
  })

  it('A14: a tab that was asleep goes back, too, when something new was made on the device meanwhile', async () => {
    const { app } = await annasDevice({ at: '/editor/own-0' })
    await screen.findByText('The editor, with unsaved changes')
    const tab = await otherTab()
    await tab.carryOut(removingAccountData)
    saveOwn('own-9', 'Made since', tab)
    await heardFrom(tab)

    await waitFor(() => expect(app.path()).toBe('/exercises'))
    expect(await screen.findByText('Made since')).toBeTruthy()
  })

  it('A14: a tab that has signed out itself follows another tab the next time', async () => {
    const { app, server } = await annasDevice()
    await tap('Sign out')
    await screen.findByLabelText('Email address')
    await act(() => deviceStore().carryOut(connecting(server.signedIn(ANNA).account)))
    expect(app.path()).toBe('/account')

    await elsewhereInTheBrowser(removingAccountData)

    await waitFor(() => expect(app.path()).toBe('/exercises'))
  })

  it('A14: a tab in which taking the device over came to nothing, as nobody waited any more, follows another tab', async () => {
    const { app } = await annasDevice()
    await act(async () => void (await takeOver(0)))
    expect(connectedNow()).toMatchObject({ email: ANNA })

    await elsewhereInTheBrowser(removingAccountData)

    await waitFor(() => expect(app.path()).toBe('/exercises'))
  })

  it('A14: signing in, and a session that ends, move no tab: nothing has gone from the device', async () => {
    store(routine('r1', 'Warm-up'))
    const app = open('/routines/r1/edit')
    await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ', changed')

    await elsewhereInTheBrowser(connecting({ id: 'anna', email: ANNA }))
    await elsewhereInTheBrowser(withSession('ended'))
    await aMoment()

    expect(app.path()).toBe('/routines/r1/edit')
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Routine name' }).value).toBe('Warm-up, changed')
  })

  it('A14: signing in leaves the header’s tabs the addresses they last showed: nothing has gone from the device', async () => {
    store(routine('r1', 'Warm-up'))
    const app = open('/routines/r1')
    await tap('Account', 'link')
    await elsewhereInTheBrowser(connecting({ id: 'anna', email: ANNA }))

    await tap('Routines', 'link')
    expect(app.path()).toBe('/routines/r1')
  })
})
