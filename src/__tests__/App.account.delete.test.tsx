import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type DeletedHere, deleteAccount } from '../account/account'
import { hearing, removingData } from '../account/decision'
import { freshIds } from '../account/freshIds'
import { type DeviceStep, forgettingAccount, type Session } from '../store/device'
import { deviceStore } from '../store/deviceStore'
import { removing, saving } from '../store/held'
import { type DeviceRecord, type RecordKey, seen } from '../store/record'
import { browserIs, connectedNow, field, type Network, networkIsBack, saveOwn, signedInAs, signInOnThePage } from '../test/account'
import { aMoment, button, notices, open, tap } from '../test/app'
import { engine, resetEngine } from '../test/metronomeEngine'
import { own, routine, stored, storedOwn, whenStored } from '../test/routines'
import { deleteAccount as deleteFrom } from '../test/signIn.contract'
import { heldNow, MARK } from '../test/swaps'
import { withSession } from '../test/sync'
import { create, edit, pull, push, type SignedInDevice } from '../test/sync.contract'
import { behindTab, heardFrom, inIndexedDB, otherTab, shownAgain, storesNothing } from '../test/tabs'

// Deleting the account, on the device where the user does it and on the others. alphaTab does not run in
// jsdom: the notation is left out, the editor is one that always has unsaved changes, and the metronome's
// engine makes no sound.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetEditor', () => import('../test/EditorWithChanges'))
vi.mock('../audio/metronome', async (original) => ({
  ...(await original<typeof import('../audio/metronome')>()),
  Metronome: (await import('../test/metronomeEngine')).SilentEngine,
}))

beforeEach(resetEngine)
afterEach(() => vi.restoreAllMocks())

const ANNA = 'anna@example.com'
const DOES = 'This deletes your account and the exercises, routines and settings stored for it on the server. They stay on this device. This cannot be undone.'
const CONFIRM = `To delete your account, confirm that it is you. We sent a code to ${ANNA}.`
const NOT_DELETED = 'Your account was not deleted. Try again.'
const NEEDS_NETWORK = 'This needs a network connection.'
const SESSION_WAS_OVER = 'Your account was not deleted: your session has ended. Sign in again, then delete it.'
const DELETED = 'Your account was deleted. Your exercises and routines are still on this device.'
const DAY = 24 * 60
/** The request to delete the account, by its name among the requests of a `Network`. */
const DELETING = 'POST /api/auth/delete-user'
/** The request of a sync run on a device with nothing to send. */
const PULL = 'GET /api/sync'
const NOT_FETCHED = 'Your account was not deleted: this device could not get your latest exercises and routines first. Try again.'

/** The dialog, once it is there. */
const dialog = () => screen.findByRole('alertdialog')
const noDialog = () => waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
/** Presses a button of the dialog. */
const answer = async (name: string) => userEvent.click(within(await dialog()).getByRole('button', { name }))
/** Opens the dialog and confirms it. */
async function confirmDeleting() {
  await tap('Delete account')
  await answer('Delete account')
}
/** Enters a code in the dialog and goes on. */
async function confirmWith(code: string) {
  const input = await field('Code')
  await userEvent.clear(input)
  await userEvent.type(input, code)
  await answer('Delete account')
}
/** What the page or the dialog says went wrong, or nothing. */
const said = () => screen.queryByRole('alert')?.textContent ?? null
const whoIsSignedIn = async () => (await fetch('/api/auth/get-session')).json()
const titles = () => storedOwn().map(({ exercise }) => exercise.title)
/** Another device changes the exercise, and the app's saves it from what it had: it becomes a swap. */
async function makeSwap(elsewhere: SignedInDevice, network: Network, id = 'own-0') {
  await push(elsewhere, [edit('exercise', id, (await pull(elsewhere)).cursor, own(id, 'Edited elsewhere'))])
  act(() => saveOwn(id, 'Edited here'))
  await network.atRest()
}

/** The user saves a routine from an edit state that opened what the device holds of it. */
const saveRoutine = (id: string, name: string) => {
  const key: RecordKey = { kind: 'routine', id }
  deviceStore().change(saving(key, routine(id, name), seen(heldNow(key)), 1000))
}

const OWN_0: RecordKey = { kind: 'exercise', id: 'own-0' }
/** The exercise with the account's version `theirs` and this device's `mine` set aside. */
const swappedAs = (theirs: string, mine: string): DeviceRecord => ({
  ...OWN_0,
  arrival: 1,
  state: 'swapped',
  account: { version: 9, doc: own('own-0', theirs), savedAt: 2 },
  swap: { doc: own('own-0', mine), savedAt: 3 },
})

/** A sync run starts while another request is on its way, and has been told that there is no session. */
async function refusedARun({ requests }: Network) {
  await waitFor(() => expect(requests.at(-1)).toBe(PULL))
  await aMoment()
}

/** The app on Anna's device, with an exercise and a routine of hers that are synced. The app is at `at`. */
async function annasDevice({ at = '/account' }: { at?: string } = {}) {
  const device = await signedInAs(ANNA)
  await push(device.elsewhere, [create('exercise', 'own-0', own('own-0', 'My fill')), create('routine', 'r1', routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'own-0', tempo: 60 }))])
  const app = open('/account')
  await device.network.atRest()
  if (at !== '/account') await app.goTo(at)
  device.network.requests.length = 0
  return { ...device, app }
}

/** The device is connected to no account, holds these exercises as ones that no account ever had, the page asks to sign in, and a notice has said once that the account was deleted. */
async function expectForgotten(kept: string[]) {
  expect(await screen.findByLabelText('Email address')).toBeTruthy()
  expect(screen.getByText(/An account keeps/)).toBeTruthy()
  await noDialog()
  expect(connectedNow()).toBeUndefined()
  const { records, meta } = await inIndexedDB()
  expect([...meta.keys()]).toEqual(['arrival'])
  expect(records.filter((record) => (record as { base?: unknown }).base !== null)).toEqual([])
  expect(titles()).toEqual(kept)
  await aMoment()
  expect(notices()).toEqual([DELETED])
}

/** The account is gone from the device, whatever notices there were on the way. */
const expectGone = async () => {
  expect(await screen.findByLabelText('Email address')).toBeTruthy()
  expect(connectedNow()).toBeUndefined()
  expect(titles()).toEqual(['My fill'])
}

describe('deleting the account', () => {
  it('A15: a dialog says what is deleted and what stays, and nothing is asked of the server before it is confirmed', async () => {
    const { network } = await annasDevice()
    await tap('Delete account')

    const asked = await dialog()
    expect(asked.textContent).toContain(DOES)
    expect(asked.textContent).not.toContain('never sent')
    expect(within(asked).getAllByRole('button').map(({ textContent }) => textContent)).toEqual(['Cancel', 'Delete account'])
    expect(network.requests).toEqual([])
  })

  it('A17: of a swapped exercise and a swapped routine the version that was shown stays, and the swap becomes one of its own: nothing is discarded, and nothing is said of it', async () => {
    const { network, elsewhere, app } = await annasDevice()
    const { cursor } = await pull(elsewhere)
    await push(elsewhere, [edit('exercise', 'own-0', cursor, own('own-0', 'Edited elsewhere')), edit('routine', 'r1', cursor, routine('r1', 'Warm-up, elsewhere'))])
    act(() => {
      saveOwn('own-0', 'Edited here')
      saveRoutine('r1', 'Warm-up, here')
    })
    await network.atRest()
    expect(await screen.findByText('2 have a version on this device that was never sent')).toBeTruthy()

    await tap('Delete account')
    expect((await dialog()).textContent).toContain(DOES)
    expect((await dialog()).textContent).not.toContain('never sent')
    await answer('Delete account')

    await expectForgotten(['Edited elsewhere', 'Edited here'])
    expect(stored().map(({ name }) => name)).toEqual(['Warm-up, elsewhere', 'Warm-up, here'])
    await app.goTo('/exercises')
    expect(await screen.findByText('Edited here')).toBeTruthy()
    expect(screen.getByText('Edited elsewhere')).toBeTruthy()
    expect(screen.queryByLabelText(MARK)).toBeNull()
  })

  it('A17: a swap that a run makes while the request is on its way stays too', async () => {
    const { network, elsewhere } = await annasDevice()
    await push(elsewhere, [edit('exercise', 'own-0', (await pull(elsewhere)).cursor, own('own-0', 'Edited elsewhere'))])
    network.whileNextIsOnItsWay(async () => {
      // What such a run leaves behind that was answered before the account was deleted.
      await deviceStore().carryOut(() => ({ changes: [[OWN_0, swappedAs('Edited elsewhere', 'Edited here')]], answer: undefined }))
    }, DELETING)
    await confirmDeleting()

    await expectForgotten(['Edited elsewhere', 'Edited here'])
  })

  it('A15: Cancel changes nothing', async () => {
    const { network } = await annasDevice()
    const before = await inIndexedDB()
    await tap('Delete account')
    await answer('Cancel')

    await noDialog()
    expect(network.requests).toEqual([])
    expect(await inIndexedDB()).toEqual(before)
    expect(screen.getByText(ANNA)).toBeTruthy()
  })

  it('A17: the server holds nothing of the account, and the device keeps what it holds, as made without an account, with what was never sent', async () => {
    const { network, server, account } = await annasDevice()
    network.cut()
    act(() => saveOwn('own-1', 'Never sent'))
    await network.atRest()
    network.mend()
    network.requests.length = 0
    await confirmDeleting()

    await expectForgotten(['My fill', 'Never sent'])
    expect(stored().map(({ name }) => name)).toEqual(['Warm-up'])
    await network.atRest()
    expect(network.requests).toEqual(['POST /api/sync', PULL, DELETING])
    expect(await whoIsSignedIn()).toBeNull()
    expect(server.signedIn(ANNA).account.id).not.toBe(account.id)
  })

  it('A17: afterwards the device syncs no more until somebody signs in, and then its records go to that account', async () => {
    const { network, server } = await annasDevice()
    await confirmDeleting()
    await screen.findByLabelText('Email address')
    await network.atRest()
    network.requests.length = 0
    networkIsBack()
    act(() => saveOwn('own-1', 'Made since'))
    await network.atRest()
    expect(network.requests).toEqual([])

    await signInOnThePage(server, 'ben@example.com')

    expect(await screen.findByText('2 exercises and 1 routine added to your account')).toBeTruthy()
  })

  it('A15: without a network the button is disabled and a line says why, until the network is back', async () => {
    await annasDevice()
    expect(screen.queryByText(NEEDS_NETWORK)).toBeNull()
    browserIs('offline')
    expect(button('Delete account').disabled).toBe(true)
    expect(screen.getByText(NEEDS_NETWORK)).toBeTruthy()
    browserIs('online')
    expect(button('Delete account').disabled).toBe(false)
    expect(screen.queryByText(NEEDS_NETWORK)).toBeNull()
  })

  it.each<[string, number, unknown, string]>([
    ['A15', 503, { error: 'auth-not-configured' }, NOT_DELETED],
    ['A15', 403, { error: 'bad-origin' }, NOT_DELETED],
    ['A4', 429, { message: 'Too many requests. Please try again later.' }, 'Too many attempts. Try again later.'],
  ])('%s: a request that is refused with %i %j says so in the dialog, and nothing changes: “%s”', async (_, status, body, text) => {
    const { network } = await annasDevice()
    const before = await inIndexedDB()
    network.whileNextIsOnItsWay(() => network.answerWith(status, body), PULL)
    await confirmDeleting()

    await waitFor(() => expect(said()).toBe(text))
    expect(within(await dialog()).getByRole('alert')).toBeTruthy()
    await network.atRest()
    expect(await inIndexedDB()).toEqual(before)

    network.mend()
    await answer('Delete account')
    await expectForgotten(['My fill'])
  })

  it('A15: what went wrong is said no more once the dialog is closed, nor when it is opened again', async () => {
    const { network } = await annasDevice()
    network.whileNextIsOnItsWay(() => network.answerWith(503, { error: 'auth-not-configured' }), PULL)
    await confirmDeleting()
    await waitFor(() => expect(said()).toBe(NOT_DELETED))
    await answer('Cancel')
    await noDialog()
    expect(said()).toBeNull()
    await tap('Delete account')
    await dialog()
    expect(said()).toBeNull()
  })

  it('A19: a device that cannot remember that it has asked does not ask: the account is not deleted', async () => {
    const { network } = await annasDevice()
    await tap('Delete account')
    await dialog()
    storesNothing()
    await answer('Delete account')

    await waitFor(() => expect(said()).toBe(NOT_DELETED))
    expect(network.requests).toEqual([])
  })

  it('A17: a device that cannot store that the account is gone says so, and forgets it when the app is opened again', async () => {
    const { app, network } = await annasDevice()
    network.whileNextIsOnItsWay(storesNothing, DELETING)
    await confirmDeleting()

    await waitFor(() => expect(said()).toBe('Your account was deleted, but this device could not store that. Open the app again.'))
    await noDialog()
    expect(notices()).not.toContain(DELETED)

    vi.restoreAllMocks()
    await app.reload()
    await waitFor(() => expect(connectedNow()).toBeUndefined())
    expect(await screen.findByLabelText('Email address')).toBeTruthy()
    expect(titles()).toEqual(['My fill'])
    // The other notice is the store's own, of the time in which it could store nothing (rule D8).
    await waitFor(() => expect(notices().filter((notice) => notice === DELETED)).toHaveLength(1))
  })

  it.each([
    ['the run', PULL],
    ['the request', DELETING],
  ])('A15: while %s is on its way the dialog can be neither confirmed again nor closed', async (_, request) => {
    const { network } = await annasDevice()
    let goOn = () => {}
    network.whileNextIsOnItsWay(() => new Promise<void>((resolve) => void (goOn = resolve)), request)
    await confirmDeleting()
    const asked = await dialog()

    await waitFor(() => expect(within(asked).getAllByRole<HTMLButtonElement>('button').map(({ disabled }) => disabled)).toEqual([true, true]))
    await userEvent.keyboard('{Escape}')
    await aMoment()
    expect(screen.queryByRole('alertdialog')).toBeTruthy()

    goOn()
    await expectForgotten(['My fill'])
  })
})

describe('the sync run before the account is deleted', () => {
  it('A15: what another device has synced since is on this one when the account is gone', async () => {
    const { network, elsewhere } = await annasDevice()
    await push(elsewhere, [create('exercise', 'own-9', own('own-9', 'Made on the phone since')), create('routine', 'r9', routine('r9', 'Also on the phone'))])
    await confirmDeleting()

    await expectForgotten(['My fill', 'Made on the phone since'])
    expect(stored().map(({ name }) => name)).toEqual(['Warm-up', 'Also on the phone'])
    expect(network.requests).toEqual([PULL, DELETING])
  })

  it('A15: so it is after a code was entered', async () => {
    const { server, elsewhere } = await annasDevice()
    await server.letMinutesPass(DAY)
    await confirmDeleting()
    await field('Code')
    await push(elsewhere, [create('exercise', 'own-9', own('own-9', 'Made on the phone since'))])
    await confirmWith(server.codeNow(ANNA) ?? '')

    await expectForgotten(['My fill', 'Made on the phone since'])
  })

  it('Y6: a delete that it dropped is told, as after any run', async () => {
    const { network, elsewhere } = await annasDevice()
    network.cut()
    act(() => deviceStore().change(removing(OWN_0, 1000)))
    await network.atRest()
    await push(elsewhere, [edit('exercise', 'own-0', (await pull(elsewhere)).cursor, own('own-0', 'Edited elsewhere'))])
    network.mend()
    await confirmDeleting()

    await screen.findByLabelText('Email address')
    await waitFor(() => expect(notices()).toHaveLength(2))
    expect([...notices()].sort()).toEqual([DELETED, '‘Edited elsewhere’ was changed on another device, so it was not deleted'].sort())
    expect(titles()).toEqual(['Edited elsewhere'])
  })

  it.each<[string, (network: Network) => unknown, string]>([
    ['gets no answer', (network) => network.cut(), NEEDS_NETWORK],
    ['fails inside the server', (network) => network.answerWith(500, { error: 'server-error' }), NOT_FETCHED],
    ['is refused, as the account has sent very much', (network) => network.answerWith(429, { error: 'too-many' }), NOT_FETCHED],
    ['is refused, as accounts are not set up', (network) => network.answerWith(503, { error: 'auth-not-configured' }), NOT_FETCHED],
    ['is refused, as it comes from elsewhere', (network) => network.answerWith(403, { error: 'bad-origin' }), NOT_FETCHED],
    ['cannot be stored', (network) => network.whileNextIsOnItsWay(storesNothing, PULL), NOT_FETCHED],
  ])('A15: when it %s the account is not deleted, the device does not count as having asked, and the dialog says why', async (_, breaks, text) => {
    const { network, elsewhere } = await annasDevice()
    await tap('Delete account')
    await dialog()
    breaks(network)
    await answer('Delete account')

    await waitFor(() => expect(said()).toBe(text))
    expect(within(await dialog()).getByRole('alert')).toBeTruthy()
    await network.atRest()
    expect(network.requests).toEqual([PULL])
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'holds' })
    expect((await pull(elsewhere)).live).toHaveLength(2)

    vi.restoreAllMocks()
    network.mend()
    await answer('Delete account')
    await expectGone()
  })

  it('A15: when another account is signed in instead, nothing is deleted, and the question about that account is asked, as after any run', async () => {
    const { network } = await annasDevice()
    network.answerWith(409, { error: 'wrong-account' })
    network.whileNextIsOnItsWay(() => network.answerWith(200, { user: { id: 'ben', email: 'ben@example.com' } }), PULL)
    await confirmDeleting()

    expect((await screen.findByRole('dialog')).textContent).toContain('Signing in as ben@example.com')
    await network.atRest()
    expect(network.requests).toEqual([PULL, 'GET /api/auth/get-session'])
    expect(connectedNow()).toMatchObject({ email: ANNA, session: { waiting: { id: 'ben' } } })
  })

  it('A15: when the device cannot store after it that it asks, the server is not asked, and the dialog says that it did not work', async () => {
    const { network, elsewhere } = await annasDevice()
    await push(elsewhere, [create('exercise', 'own-9', own('own-9', 'Made on the phone since'))])
    // What the run brings is stored, and nothing after it.
    const stop = deviceStore().subscribe(storesNothing)
    await confirmDeleting()

    await waitFor(() => expect(said()).toBe('Your account was not deleted. Try again.'))
    stop()
    expect(titles()).toEqual(['My fill', 'Made on the phone since'])
    expect(network.requests).toEqual([PULL])
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'holds' })
  })

  it('A14: when another tab removes the account’s data meanwhile and there is no session, nothing is left to delete: the page asks for an address', async () => {
    const { server, account, network } = await annasDevice()
    server.endSessionsOf(account.id)
    network.whileNextIsOnItsWay(async () => {
      const tab = await otherTab()
      await tab.carryOut(withSession('ended'))
      await tab.carryOut(removingData(0))
      await heardFrom(tab)
    }, PULL)
    await expect(deleteAccount(account.id)).resolves.toMatchObject({ ok: false })
    await act(aMoment)

    expect(network.requests).toEqual([PULL])
    expect(connectedNow()).toBeUndefined()
    expect(notices()).not.toContain(DELETED)
  })

  it.each<[string, Session, DeletedHere]>([
    ['A19: a device that had asked before', 'asked', { ok: true }],
    ['A10: a device on which another account waits', { waiting: { id: 'ben', email: 'ben@example.com' } }, { ok: false, why: 'not-available' }],
  ])('%s and finds no session is through without a request: %j', async (_, session, comes) => {
    const { server, account, network } = await annasDevice()
    server.endSessionsOf(account.id)
    await act(() => deviceStore().carryOut(withSession(session)))
    expect(await act(() => deleteAccount(account.id))).toEqual(comes)
    expect(network.requests).not.toContain(DELETING)
  })

  it('A19: that an earlier request never arrived is said no more once the user asks again: what the dialog says then is of this one', async () => {
    const { network } = await annasDevice()
    await act(() => deviceStore().carryOut(withSession('missed')))
    expect(said()).toBe(NOT_DELETED)
    network.answerWith(500, { error: 'server-error' })
    await confirmDeleting()

    await waitFor(() => expect(said()).toBe(NOT_FETCHED))
    expect(connectedNow()).toMatchObject({ session: 'holds' })
  })

  it('A19: a run that goes through shows that an earlier request never arrived: that is not said while this one is on its way', async () => {
    const { network } = await annasDevice()
    await act(() => deviceStore().carryOut(withSession('asked')))
    const heard: Array<string | null> = []
    network.whileNextIsOnItsWay(async () => {
      await aMoment()
      heard.push(said())
    }, DELETING)
    const watching = new MutationObserver(() => void heard.push(said()))
    watching.observe(document.body, { childList: true, subtree: true, characterData: true })
    await confirmDeleting()
    await expectForgotten(['My fill'])
    watching.disconnect()
    expect(new Set(heard)).toEqual(new Set([null]))
  })
})

describe('deleting the account with a sign-in that is older than 24 hours', () => {
  /** Anna's device, whose sign-in is a day old, after the dialog was confirmed: it asks for a code. */
  async function atTheCode() {
    const device = await annasDevice()
    await device.server.letMinutesPass(DAY)
    await confirmDeleting()
    await field('Code')
    return { ...device, code: device.server.codeNow(ANNA) ?? '' }
  }

  it('A16: a code is sent to the account’s address and asked for first, and with the right one the account is deleted', async () => {
    const { network, code, server, account } = await atTheCode()
    const asked = await dialog()
    expect(asked.textContent).toContain(CONFIRM)
    expect(within(asked).getAllByRole('button').map(({ textContent }) => textContent)).toEqual(['Delete account', 'Send a new code', 'Cancel'])
    expect(network.requests).toEqual([PULL, DELETING, 'POST /api/auth/email-otp/send-verification-otp'])
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'holds' })

    await confirmWith(code)

    await expectForgotten(['My fill'])
    expect(server.signedIn(ANNA).account.id).not.toBe(account.id)
    expect(localStorage.getItem('stick-figures.account.code-step')).toBeNull()
  })

  it('A16: the step is there again after the app was closed and opened, and goes on from there', async () => {
    const { app, code, network } = await atTheCode()
    await app.reload()
    await network.atRest()

    expect((await dialog()).textContent).toContain(CONFIRM)
    await confirmWith(code)
    await expectForgotten(['My fill'])
  })

  it('A16: a swap that came since the user confirmed holds nothing up: with the right code the account is deleted, and both versions stay', async () => {
    const { app, network, elsewhere, code } = await atTheCode()
    await makeSwap(elsewhere, network)
    await app.reload()
    await network.atRest()
    await confirmWith(code)

    await expectForgotten(['Edited elsewhere', 'Edited here'])
  })

  it('A16: Cancel leaves the account as it is, and the step does not come back', async () => {
    const { app, network, elsewhere } = await atTheCode()
    await answer('Cancel')
    await noDialog()
    await app.reload()
    await network.atRest()

    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByText(ANNA)).toBeTruthy()
    expect((await pull(elsewhere)).live).toHaveLength(2)
    await tap('Delete account')
    expect((await dialog()).textContent).toContain(DOES)
  })

  it('A16: a wrong code deletes nothing and can be tried again, and after the third a new one can be sent', async () => {
    const { server, code } = await atTheCode()
    const wrong = code === '000000' ? '000001' : '000000'
    for (const says of ['That code is not right. Check it and try again.', 'That code is not right. Check it and try again.', 'That code is no longer valid. Ask for a new one.']) {
      await confirmWith(wrong)
      await waitFor(() => expect(button('Send a new code').disabled).toBe(false))
      expect(said()).toBe(says)
    }
    expect(connectedNow()).toMatchObject({ email: ANNA })

    await answer('Send a new code')
    expect(await screen.findByText(`To delete your account, confirm that it is you. We sent a new code to ${ANNA}.`)).toBeTruthy()
    await confirmWith(server.codeNow(ANNA) ?? '')
    await expectForgotten(['My fill'])
  })

  it('A16: when no code can be sent the dialog says why', async () => {
    const { network, server } = await annasDevice()
    await server.letMinutesPass(DAY)
    network.whileNextIsOnItsWay(() => network.answerWith(429, { message: 'Too many requests. Please try again later.' }), DELETING)
    await confirmDeleting()

    await waitFor(() => expect(said()).toBe('Too many attempts. Try again later.'))
    expect(screen.queryByLabelText('Code')).toBeNull()
    expect((await dialog()).textContent).toContain(DOES)
  })

  it('A16: the code step cannot be left while a code is being checked: what was cancelled would go on', async () => {
    const { network, code } = await atTheCode()
    let goOn = () => {}
    network.whileNextIsOnItsWay(() => new Promise<void>((resolve) => void (goOn = resolve)))
    await confirmWith(code)
    await userEvent.keyboard('{Escape}')
    await aMoment()
    expect(button('Cancel').disabled).toBe(true)
    expect(screen.queryByRole('alertdialog')).toBeTruthy()
    goOn()
    await expectForgotten(['My fill'])
  })

  it('A16: when the session ends meanwhile the page asks to sign in from the start: the code was for deleting', async () => {
    const { server, account } = await atTheCode()
    server.endSessionsOf(account.id)
    networkIsBack()

    expect((await field('Email address')).value).toBe(ANNA)
    expect(screen.queryByLabelText('Code')).toBeNull()
  })

  it('A16: a code that signs in to the account that came after this one deletes nothing: that account was not meant', async () => {
    const { server, network } = await atTheCode()
    await deleteFrom(server.signedIn(ANNA).browser)
    // The code went with the account, so another one is sent.
    await answer('Send a new code')
    await screen.findByText(/We sent a new code/)
    network.requests.length = 0
    await confirmWith(server.codeNow(ANNA) ?? '')

    expect(await screen.findByText('1 exercise and 1 routine added to your account')).toBeTruthy()
    await network.atRest()
    expect(network.requests).not.toContain(DELETING)
    await noDialog()
    expect(await whoIsSignedIn()).toMatchObject({ user: { email: ANNA } })
  })
})

describe('deleting the account when the session has ended and the device does not know it yet', () => {
  /** Who finds out that there is no session: the run that comes before the request to delete the account, or that request. */
  type Finds = 'the run' | 'the request'
  /** Anna's device, whose session has ended at the server, or ends there once the run has been answered. Her account and all it holds are still there. */
  async function sessionOver(finds: Finds = 'the run') {
    const device = await annasDevice()
    const end = () => void device.server.endSessionsOf(device.account.id)
    if (finds === 'the run') end()
    else device.network.whileNextIsOnItsWay(end, PULL)
    return device
  }
  /** Nothing was removed and no version number forgotten, and the page says that the session has ended and the account was not deleted. */
  async function expectNotDeleted({ elsewhere }: { elsewhere: SignedInDevice }, before: Awaited<ReturnType<typeof inIndexedDB>>) {
    expect(await screen.findByText(SESSION_WAS_OVER)).toBeTruthy()
    expect(screen.getByText(/^Your session has ended. Everything/)).toBeTruthy()
    await noDialog()
    const now = await inIndexedDB()
    expect(now.records).toEqual(before.records)
    expect(now.meta.get('cursor')).toBe(before.meta.get('cursor'))
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'ended-undeleted' })
    expect((await pull(elsewhere)).live).toHaveLength(2)
  }

  it.each<[Finds, string[]]>([
    ['the run', [PULL]],
    ['the request', [PULL, DELETING]],
  ])('A19: when %s finds that out the account is not deleted: the session has ended, nothing is removed, and the page says both, also after a reload', async (finds, requests) => {
    const device = await sessionOver(finds)
    const before = await inIndexedDB()
    await confirmDeleting()
    await expectNotDeleted(device, before)
    await device.network.atRest()
    expect(device.network.requests).toEqual(requests)
    expect(notices()).toEqual([])

    await device.app.reload()
    await device.network.atRest()
    await expectNotDeleted(device, before)
  })

  it.each<Finds>(['the run', 'the request'])('A19: that an earlier request never arrived is no request whose answer is still open, when %s finds no session', async (finds) => {
    const device = await sessionOver(finds)
    await act(() => deviceStore().carryOut(withSession('missed')))
    const before = await inIndexedDB()
    await confirmDeleting()
    await expectNotDeleted(device, before)
  })

  it('A19: a run that finds no session while the request is on its way does not take the account for deleted either', async () => {
    const device = await annasDevice()
    const before = await inIndexedDB()
    device.network.whileNextIsOnItsWay(() => {
      device.server.endSessionsOf(device.account.id)
      device.network.whileNextIsOnItsWay(async () => {
        networkIsBack()
        await refusedARun(device.network)
      }, DELETING)
    }, PULL)
    await confirmDeleting()
    await expectNotDeleted(device, before)
    await device.network.atRest()
    await expectNotDeleted(device, before)
    expect(device.network.requests).toEqual([PULL, DELETING, PULL])
  })

  it('A19: after signing in again the page says it no more, and the account can be deleted', async () => {
    const { server, network } = await sessionOver()
    await confirmDeleting()
    await screen.findByText(SESSION_WAS_OVER)
    await signInOnThePage(server, ANNA)

    expect(await screen.findByText('All synced')).toBeTruthy()
    await network.atRest()
    expect(screen.queryByText(SESSION_WAS_OVER)).toBeNull()
    await confirmDeleting()
    await expectForgotten(['My fill'])
  })

  it('A19: another tab has learned it before, and this one has not heard of it: the page says both here, too, and the server is asked for nothing', async () => {
    const device = await annasDevice()
    await tap('Delete account')
    await dialog()
    await behindTab((tab) => void tab.carryOut(withSession('ended')))
    const before = await inIndexedDB()
    await answer('Delete account')
    await expectNotDeleted(device, before)
    expect(device.network.requests).toEqual([])
  })

  it('A10: another account that somebody signed in to in another tab goes on waiting for the answer to its question', async () => {
    const { network } = await annasDevice()
    await tap('Delete account')
    await dialog()
    const waiting = { waiting: { id: 'ben', email: 'ben@example.com' } }
    await behindTab((tab) => void tab.carryOut(withSession(waiting)))
    await answer('Delete account')

    expect((await screen.findByRole('dialog')).textContent).toContain('Signing in as ben@example.com')
    await act(aMoment)
    expect(connectedNow()).toMatchObject({ email: ANNA, session: waiting })
    expect(network.requests).toEqual([])
  })

  it('A19: a device that cannot store it says so nonetheless', async () => {
    const { network } = await sessionOver()
    network.whileNextIsOnItsWay(storesNothing, PULL)
    await confirmDeleting()

    await waitFor(() => expect(said()).toBe(SESSION_WAS_OVER))
    await noDialog()
    expect(titles()).toEqual(['My fill'])
  })
})

describe('a request to delete the account whose answer is lost', () => {
  /** The request arrives, and its answer does not. */
  const loseTheAnswer = (network: Network) =>
    network.whileNextIsOnItsWay(() => {
      throw new TypeError('Failed to fetch')
    }, DELETING)

  /** Anna's device after a request to delete the account that got no answer. `arrived`: the server did as it was asked. */
  async function unanswered(arrived: boolean) {
    const device = await annasDevice()
    if (arrived) loseTheAnswer(device.network)
    else device.network.whileNextIsOnItsWay(() => device.network.cut(), PULL)
    await confirmDeleting()
    await waitFor(() => expect(said()).toBe(NEEDS_NETWORK))
    await device.network.atRest()
    device.network.mend()
    return device
  }

  it('A19: changes nothing on the device but that it has asked, also after a reload', async () => {
    const { app, network } = await unanswered(true)
    network.cut()
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'asked' })
    expect(titles()).toEqual(['My fill'])
    await app.reload()
    await network.atRest()
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'asked' })
    expect(screen.getByText(ANNA)).toBeTruthy()
    expect(said()).toBeNull()
  })

  it.each<[string, (device: Awaited<ReturnType<typeof unanswered>>) => unknown]>([
    ['the next sync run', () => networkIsBack()],
    ['the first run after the app was opened again', ({ app }) => app.reload()],
    ['asking again', () => answer('Delete account')],
  ])('A19: the account turns out to be deleted with %s: the device forgets it, says so once, and says nothing of an ended session', async (_, next) => {
    const device = await unanswered(true)
    device.network.requests.length = 0
    await next(device)
    await expectForgotten(['My fill'])
    await device.network.atRest()
    // Asking again is no reason to send the request again: the run before it has found out.
    expect(device.network.requests).toEqual([PULL])
  })

  it('A17: a swap that is made before the device finds out that the account is gone stays: both versions are there', async () => {
    const { network } = await unanswered(true)
    // An editor in another tab that had opened what the account has replaced since: its save is set aside.
    const tab = await otherTab()
    await act(async () => {
      tab.change(saving(OWN_0, own('own-0', 'Saved in the other tab'), { arrival: -1 }, 1000))
      await heardFrom(tab)
    })
    expect(heldNow(OWN_0)?.state).toBe('swapped')
    networkIsBack()
    await expectForgotten(['My fill', 'Saved in the other tab'])
    await network.atRest()
  })

  it.each<[number, unknown]>([
    [429, { message: 'Too many requests. Please try again later.' }],
    [503, { error: 'auth-not-configured' }],
    [403, { error: 'bad-origin' }],
  ])('A19: asking again is refused with %i, which says nothing of the earlier request: the device goes on waiting for the answer, and forgets the account with the next run', async (status, body) => {
    const { network } = await unanswered(true)
    network.answerWith(status, body)
    await answer('Delete account')
    await waitFor(() => expect(button('Cancel').disabled).toBe(false))
    await network.atRest()
    expect(connectedNow()).toMatchObject({ session: 'asked' })

    network.mend()
    networkIsBack()
    await expectForgotten(['My fill'])
  })

  it('A19: asking again with a sign-in that is too old shows that the session holds: the earlier request never arrived', async () => {
    const { server } = await unanswered(false)
    await server.letMinutesPass(DAY)
    await answer('Delete account')
    await field('Code')
    expect(connectedNow()).toMatchObject({ session: 'holds' })
  })

  it('A19: the request never arrived: the next run says so on the page, the sync goes on, and the user can try again', async () => {
    const { network } = await unanswered(false)
    await answer('Cancel')
    await noDialog()
    expect(said()).toBeNull()
    networkIsBack()

    await waitFor(() => expect(said()).toBe(NOT_DELETED))
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'missed' })
    act(() => saveOwn('own-1', 'Made since'))
    await network.atRest()
    expect(await screen.findByText('All synced')).toBeTruthy()
    expect(said()).toBe(NOT_DELETED)

    await confirmDeleting()
    await expectForgotten(['My fill', 'Made since'])
  })

  it('A19: with the dialog still open it says so there', async () => {
    await unanswered(false)
    networkIsBack()
    await waitFor(() => expect(said()).toBe(NOT_DELETED))
    expect(within(await dialog()).getByRole('alert')).toBeTruthy()
  })

  it('A19: that it was not deleted is still said after a reload, and no more once the user has let it be', async () => {
    const { app, network } = await unanswered(false)
    networkIsBack()
    await waitFor(() => expect(said()).toBe(NOT_DELETED))
    await app.reload()
    await network.atRest()
    expect(said()).toBe(NOT_DELETED)

    await tap('Delete account')
    await answer('Cancel')
    await waitFor(() => expect(said()).toBeNull())
    await noDialog()
    expect(connectedNow()).toMatchObject({ session: 'holds' })
  })

  it('A19: a failure inside the server says nothing of the account: the device goes on counting as having asked', async () => {
    const { network } = await annasDevice()
    network.whileNextIsOnItsWay(() => network.answerWith(500, { error: 'server-error' }), PULL)
    await confirmDeleting()
    await waitFor(() => expect(said()).toBe(NEEDS_NETWORK))
    networkIsBack()
    await network.atRest()
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'asked' })
  })

  it('A19: a session that ends on a device that has not asked is an ended session: everything stays the account’s', async () => {
    const { server, account } = await annasDevice()
    server.endSessionsOf(account.id)
    networkIsBack()
    expect(await screen.findByText(/^Your session has ended. Everything/)).toBeTruthy()
    expect(connectedNow()).toMatchObject({ email: ANNA, session: 'ended' })
  })

  it('A17: a run that finds no session while the answer is on its way waits for that answer: the account is forgotten once, and that is said once', async () => {
    const { network } = await annasDevice()
    network.whileNextIsOnItsWay(async () => {
      networkIsBack()
      await refusedARun(network)
    }, DELETING)
    await confirmDeleting()

    await expectForgotten(['My fill'])
    await network.atRest()
    expect(network.requests).toEqual([PULL, DELETING, PULL])
  })

  it('A19: a run that was answered before the request arrived does not hide that it was asked', async () => {
    const { network } = await annasDevice()
    network.whileNextIsOnItsWay(async () => {
      // What such a run leaves behind, while the request is still on its way.
      await deviceStore().carryOut(withSession('missed'))
      throw new TypeError('Failed to fetch')
    }, DELETING)
    await confirmDeleting()
    await waitFor(() => expect(said()).toBe(NEEDS_NETWORK))
    expect(connectedNow()).toMatchObject({ session: 'asked' })
  })
})

describe('the other devices of a deleted account', () => {
  /**
   * The app is Anna's tablet, which holds two synced exercises, one of them changed since and not sent, and one
   * whose delete was not sent. On her phone she deletes the account, and signs in again when `phone` is given,
   * which puts its records into the new account first.
   */
  async function deletedOnThePhone(phone: Array<ReturnType<typeof create>> = []) {
    const device = await annasDevice()
    await push(device.elsewhere, [create('exercise', 'own-1', own('own-1', 'My other fill')), create('exercise', 'own-2', own('own-2', 'Deleted on the tablet'))])
    networkIsBack()
    await device.network.atRest()
    device.network.cut()
    act(() => {
      saveOwn('own-1', 'Changed on the tablet')
      deviceStore().change(removing({ kind: 'exercise', id: 'own-2' }, 1000))
    })
    await device.network.atRest()
    await deleteFrom(device.server.signedIn(ANNA).browser)
    if (phone.length > 0) await push(device.server.deviceOf(device.server.signedIn(ANNA).account.id), phone)
    device.network.mend()
    networkIsBack()
    expect(await screen.findByText(/^Your session has ended. Everything/)).toBeTruthy()
    return device
  }

  it('A18: finds its session ended, says so once, and keeps everything', async () => {
    await deletedOnThePhone()
    expect(await screen.findByText('Your session has ended. Sign in again to keep syncing.')).toBeTruthy()
    expect((await field('Email address')).value).toBe(ANNA)
    expect(titles()).toEqual(['My fill', 'Changed on the tablet'])
  })

  it('A18: signing in again with the same address asks nothing: its records, the change that was never sent among them, are added to the new account', async () => {
    const { server, network, account } = await deletedOnThePhone()
    await signInOnThePage(server, ANNA)

    expect(await screen.findByText('2 exercises and 1 routine added to your account')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    await network.atRest()
    expect(await screen.findByText('All synced')).toBeTruthy()
    expect(notices()).not.toContain(DELETED)
    const now = connectedNow()
    expect(now?.account).not.toBe(account.id)
    const { changed } = await pull(server.deviceOf(now?.account ?? ''))
    expect(changed.map(({ kind, id }) => `${kind}/${id}`).sort()).toEqual(['exercise/own-0', 'exercise/own-1', 'routine/r1'])
    expect(titles()).toEqual(['My fill', 'Changed on the tablet'])
  })

  it('A18: a record that the other device put into the new account first with other content becomes a swap, and one with the same content does not', async () => {
    const { server, network } = await deletedOnThePhone([create('exercise', 'own-0', own('own-0', 'My fill')), create('exercise', 'own-1', own('own-1', 'Changed on the phone'))])
    await signInOnThePage(server, ANNA)

    expect(await screen.findByText('1 has a version on this device that was never sent')).toBeTruthy()
    await network.atRest()
    expect(titles()).toEqual(['My fill', 'Changed on the phone'])
  })

  it('A17: signing in again with the same address discards no swap: it is an exercise of its own, is counted with what is added to the new account, and reaches it', async () => {
    const device = await annasDevice()
    const { server, network, elsewhere } = device
    await makeSwap(elsewhere, network)
    await deleteFrom(server.signedIn(ANNA).browser)
    networkIsBack()
    await screen.findByText(/^Your session has ended. Everything/)
    await signInOnThePage(server, ANNA)

    expect(await screen.findByText('2 exercises and 1 routine added to your account')).toBeTruthy()
    await network.atRest()
    expect(await screen.findByText('All synced')).toBeTruthy()
    expect(titles()).toEqual(['Edited elsewhere', 'Edited here'])
    const { changed } = await pull(server.deviceOf(connectedNow()?.account ?? ''))
    const [first, second] = storedOwn()
    expect(changed.filter(({ kind }) => kind === 'exercise').map(({ doc }) => doc)).toEqual([first, second])
    await device.app.goTo('/exercises')
    expect(await screen.findByText('Edited here')).toBeTruthy()
  })

  it('A18: signing in with another address asks the question of rule A10', async () => {
    const { server } = await deletedOnThePhone()
    await signInOnThePage(server, 'ben@example.com')
    expect((await screen.findByRole('dialog')).textContent).toContain(`This device still holds the exercises and routines of ${ANNA}.`)
    expect(titles()).toEqual(['My fill', 'Changed on the tablet'])
  })
})

describe('the open tabs when the device forgets a deleted account', () => {
  /**
   * Another tab of the browser carries out what `step` says, and this tab hears of it. From then on there is no
   * way to the server: it does not know the account that came after, and a run would lead back to the one before.
   */
  const elsewhereInTheBrowser = async (step: DeviceStep<unknown>, network: Network) => {
    network.cut()
    const tab = await otherTab()
    await tab.carryOut(step)
    await heardFrom(tab)
    await act(aMoment)
  }
  const forgets: [string, DeviceStep<unknown>] = ['its account was deleted', forgettingAccount(freshIds())]
  const renews: [string, DeviceStep<unknown>] = ['its address was signed in to the account that came after it', hearing({ account: { id: 'anna-2', email: ANNA } }, freshIds())]

  it.each([forgets, renews])('A17: an editor with unsaved changes stays open when %s: the record is still there', async (_, step) => {
    const { app, network } = await annasDevice({ at: '/editor/own-0' })
    await screen.findByText('The editor, with unsaved changes')

    await elsewhereInTheBrowser(step, network)

    expect(app.path()).toBe('/editor/own-0')
    expect(screen.getByText('The editor, with unsaved changes')).toBeTruthy()
  })

  it.each([forgets, renews])('A17: an edit state keeps its unsaved changes when %s, and they can be saved', async (_, step) => {
    const { app, network } = await annasDevice({ at: '/routines/r1/edit' })
    await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ', changed')

    await elsewhereInTheBrowser(step, network)

    expect(app.path()).toBe('/routines/r1/edit')
    await tap('Save')
    expect(await screen.findByRole('heading', { name: 'Warm-up, changed' })).toBeTruthy()
    expect(screen.queryByText(/never sent|Which version/)).toBeNull()
  })

  it.each([forgets, renews])('A17: an editor that is open on a swapped exercise stays open when %s, and asks nothing', async (_, step) => {
    const { app, network } = await annasDevice()
    await act(() => deviceStore().carryOut(() => ({ changes: [[OWN_0, swappedAs('Edited elsewhere', 'Edited here')]], answer: undefined })))
    await app.goTo('/editor/own-0')
    await userEvent.click(await screen.findByRole('button', { name: 'Open the account’s' }))
    await screen.findByText('The editor, with unsaved changes')

    await elsewhereInTheBrowser(step, network)

    expect(app.path()).toBe('/editor/own-0')
    expect(screen.getByText('The editor, with unsaved changes')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(titles()).toEqual(['Edited elsewhere', 'Edited here'])
  })

  it.each([forgets, renews])('A17: an edit state that shows this device’s version of a swapped routine goes on with it when %s, and saves it where it was opened', async (_, step) => {
    const { app, network, elsewhere } = await annasDevice()
    await push(elsewhere, [edit('routine', 'r1', (await pull(elsewhere)).cursor, routine('r1', 'Warm-up, elsewhere'))])
    act(() => saveRoutine('r1', 'Warm-up, here'))
    await network.atRest()
    await app.goTo('/routines/r1')
    await userEvent.click(await screen.findByRole('button', { name: 'Open this device’s' }))
    await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ' and now')

    await elsewhereInTheBrowser(step, network)
    expect(stored().map(({ name }) => name)).toEqual(['Warm-up, elsewhere', 'Warm-up, here'])
    await tap('Save')

    expect(await screen.findByRole('heading', { name: 'Warm-up, here and now' })).toBeTruthy()
    await whenStored()
    expect(stored().map(({ id, name }) => [id === 'r1', name])).toEqual([[true, 'Warm-up, here and now'], [false, 'Warm-up, here']])
  })

  it.each([forgets, renews])('A17: a practice goes on, and its click with it, when %s', async (_, step) => {
    const { app, network } = await annasDevice({ at: '/routines/r1/practise' })
    await tap('Click')
    expect(engine.running).toBe(true)

    await elsewhereInTheBrowser(step, network)

    expect(app.path()).toBe('/routines/r1/practise')
    expect(engine.running).toBe(true)
  })

  it.each([forgets, renews])('A17: the header’s tabs still lead to what they last showed when %s', async (_, step) => {
    const { app, network } = await annasDevice({ at: '/routines/r1' })
    await tap('Account', 'link')

    await elsewhereInTheBrowser(step, network)

    expect(app.path()).toBe('/account')
    await tap('Routines', 'link')
    expect(app.path()).toBe('/routines/r1')
  })

  it('A17: a tab on a device that holds no exercise or routine of its own stays where it is, too', async () => {
    const { network } = await signedInAs(ANNA)
    const app = open('/editor')
    await screen.findByText('The editor, with unsaved changes')

    await elsewhereInTheBrowser(withSession('asked'), network)
    await elsewhereInTheBrowser(forgettingAccount(freshIds()), network)

    expect(app.path()).toMatch(/^\/editor\//)
    expect(screen.getByText('The editor, with unsaved changes')).toBeTruthy()
  })

  it('A17: so it does when it was asleep, and has not heard that the user asked for the account to be deleted', async () => {
    await signedInAs(ANNA)
    const app = open('/editor')
    await screen.findByText('The editor, with unsaved changes')
    const at = app.path()

    await behindTab((tab) => {
      void tab.carryOut(withSession('asked'))
      void tab.carryOut(forgettingAccount(freshIds()))
    })
    await shownAgain()
    await act(aMoment)

    expect(connectedNow()).toBeUndefined()
    expect(app.path()).toBe(at)
    expect(screen.getByText('The editor, with unsaved changes')).toBeTruthy()
  })

  it('A17: an open account page asks for an address again, and says nothing: the tab that did it does', async () => {
    const { network } = await annasDevice()
    await elsewhereInTheBrowser(withSession('asked'), network)
    await elsewhereInTheBrowser(forgettingAccount(freshIds()), network)

    expect(await screen.findByLabelText('Email address')).toBeTruthy()
    expect(screen.getByText(/An account keeps/)).toBeTruthy()
    expect(connectedNow()).toBeUndefined()
    expect(storedOwn()).toEqual([own('own-0', 'My fill')])
    await waitFor(() => expect(notices()).toEqual([]))
  })
})
