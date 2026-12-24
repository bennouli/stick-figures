import { act, configure, fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, vi } from 'vitest'
import { newExerciseId } from '../editor/sheet'
import { savingExercise } from '../exercise/store'
import { type Account, type Connected, connecting } from '../store/device'
import { type DeviceStore, deviceStore } from '../store/deviceStore'
import { insteadOf } from '../store/editing'
import { heldAt } from '../store/held'
import { type RecordKey, seen } from '../store/record'
import type { StandInBrowser, StandInServer } from './standInServer'
import { standInServer } from './standInServer'
import type { SignedInDevice } from './sync.contract'
import { tap } from './app'
import { own } from './routines'

// The whole app and a server, for the tests that go through the screen: the app asks the stand-in server
// with its own `fetch`, as it asks the Worker in a browser. A request that fails is no failure to the app,
// so a test that says that nothing is sent looks at `requests`: they are there also when they never arrived.

// Between a press on this screen and what it brings lie a request, a run and several transactions of the
// store. That takes milliseconds, and has passed the limits below on a machine that several suites share.
configure({ asyncUtilTimeout: 5000 })
vi.setConfig({ testTimeout: 20_000 })

/** The network between the app and the server, which a test can break. */
export interface Network {
  /** Every request the app has made, in order, as `POST /api/sync`: also those that never arrived. */
  readonly requests: string[]
  /** From now on no request arrives, as without a network. The browser does not know it yet. */
  cut(): void
  /** From now on every request is answered with this, and does not reach the server. */
  answerWith(status: number, body: unknown): void
  /** From now on requests reach the server again. */
  mend(): void
  /**
   * The next request does this while it is on its way: after the server has taken it, and before its answer
   * arrives. With a `request`, named as in `requests`, it is the next one of that name.
   */
  whileNextIsOnItsWay(what: () => void | Promise<void>, request?: string): void
  /** Resolves once nothing is on its way, nothing is being stored, and the screen shows what came of it. */
  atRest(): Promise<void>
}

/** The clock the test really runs by, also in a test that stops the app's. */
const { setTimeout: inRealTime } = globalThis
/** A moment in which everything that is ready to go on goes on. */
const aTurn = () => new Promise<void>((resolve) => void inRealTime(resolve, 1))
/** So many turns without a request say that nothing is going on: between two requests of a run lie some steps of the store. */
const QUIET_TURNS = 5

let latest: Network | undefined
// A run that is still going on when a test ends would ask the server of the next one, and what it brought
// back would be done to the next test's device.
afterEach(() => latest?.atRest())

/** Puts the app onto the network, where `browser` is the app's browser on the server. */
export function online(browser: StandInBrowser): Network {
  const requests: string[] = []
  let onTheWay = 0
  let instead: (() => Response) | undefined
  let meanwhile: { what: () => void | Promise<void>; request: string | undefined } | undefined

  vi.stubGlobal('fetch', async (path: string, request?: RequestInit) => {
    const name = `${request?.method ?? 'GET'} ${path.split('?')[0]}`
    requests.push(name)
    const during = meanwhile && (meanwhile.request ?? name) === name ? meanwhile.what : undefined
    if (during) meanwhile = undefined
    onTheWay += 1
    try {
      const answer = instead ? instead() : await browser.fetch(path, request)
      await during?.()
      return answer
    } finally {
      onTheWay -= 1
    }
  })

  latest = {
    requests,
    cut: () =>
      void (instead = () => {
        throw new TypeError('Failed to fetch')
      }),
    answerWith: (status, body) => void (instead = () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })),
    mend: () => void (instead = undefined),
    whileNextIsOnItsWay: (what, request) => void (meanwhile = { what, request }),
    atRest: () =>
      act(async () => {
        for (let quiet = 0; quiet < QUIET_TURNS; quiet++) {
          const before = requests.length
          await deviceStore().settled()
          await aTurn()
          if (onTheWay > 0 || requests.length > before) quiet = -1
        }
      }),
  }
  return latest
}

/** The app on a device that is connected to an account, and what stands around it. */
export interface AppsDevice {
  server: StandInServer
  network: Network
  account: Account
  /** Another device of the same account, as the server knows it: what a test pushes to and pulls from. */
  elsewhere: SignedInDevice
}

/** The app on a device that nobody has signed in on, with a server it can reach. */
export function visiting(server: StandInServer = standInServer()): Pick<AppsDevice, 'server' | 'network'> {
  return { server, network: online(server.browser()) }
}

/**
 * The app on a device whose user signed in on an earlier visit: the browser has the session, and the device
 * store is connected to the account. Nothing has been synced yet. Call it before the app is opened.
 */
export async function signedInAs(email: string, server: StandInServer = standInServer()): Promise<AppsDevice> {
  const { browser, account } = server.signedIn(email)
  const network = online(browser)
  await deviceStore().carryOut(connecting(account))
  return { server, network, account, elsewhere: server.deviceOf(account.id) }
}

/** The account the device is connected to and what it knows of its session, as the app's store shows it. */
export const connectedNow = (): Connected | undefined => deviceStore().connected()

/**
 * What the browser says of its network, and that it has changed. A test that says that there is none gives
 * the browser back with `vi.restoreAllMocks`.
 */
export function browserIs(state: 'online' | 'offline') {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(state === 'online')
  fireEvent(window, new Event(state))
}
/** The app comes to the front again, as when the user switches back to it. */
export const comesToTheFront = () => void fireEvent(document, new Event('visibilitychange'))
/** The browser says that the network is back. */
export const networkIsBack = () => void fireEvent(window, new Event('online'))

/**
 * The user saves an exercise of their own from an editor that opened what the device holds of it, in this
 * tab or in another. What the account has of it stays known, as it does not with `storeOwn`, which puts
 * records in place of others.
 */
export function saveOwn(id: string, title: string, tab: DeviceStore = deviceStore()) {
  const key: RecordKey = { kind: 'exercise', id }
  const edited = { opened: seen(heldAt(tab.records(), key)), changed: true, instead: insteadOf(key, newExerciseId, tab) }
  tab.change(savingExercise(own(id, title), edited, 1000))
}

// The account page, as the user works it.

/** The field with that label, once it is there. */
export const field = (label: string) => screen.findByLabelText<HTMLInputElement>(label)

/** Puts `text` into the field with that label, in place of what is there, and presses the button that sends it. */
async function send(label: string, text: string, button: string) {
  const input = await field(label)
  await userEvent.clear(input)
  await userEvent.type(input, text)
  await tap(button)
}

/** Has a code sent to an address. */
export const sendCode = (address: string) => send('Email address', address, 'Send code')

/** Enters a code and presses Sign in. */
export const enterCode = (code: string) => send('Code', code, 'Sign in')

/** Signs in on the open account page: has a code sent to the address, and enters it. */
export async function signInOnThePage(server: StandInServer, address: string) {
  await sendCode(address)
  await field('Code')
  await enterCode(server.codeNow(address) ?? '')
}
