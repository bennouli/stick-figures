import { act, fireEvent } from '@testing-library/react'
import { vi } from 'vitest'
import { type Account, type Connected, connecting } from '../store/device'
import { deviceStore } from '../store/deviceStore'
import type { StandInBrowser, StandInServer } from './standInServer'
import { standInServer } from './standInServer'
import type { SignedInDevice } from './sync.contract'

// The whole app and a server, for the tests that go through the screen: the app asks the stand-in server
// with its own `fetch`, as it asks the Worker in a browser. A request that fails is no failure to the app,
// so a test that says that nothing is sent looks at `requests`: they are there also when they never arrived.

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
  /** The next request does this while it is on its way: after the server has taken it, and before its answer arrives. */
  whileNextIsOnItsWay(what: () => void | Promise<void>): void
  /** Resolves once nothing is on its way, nothing is being stored, and the screen shows what came of it. */
  atRest(): Promise<void>
}

/** A moment in which everything that is ready to go on goes on. */
const aTurn = () => new Promise<void>((resolve) => void setTimeout(resolve, 1))
/** So many turns without a request say that nothing is going on: between two requests of a run lie some steps of the store. */
const QUIET_TURNS = 5

/** Puts the app onto the network, where `browser` is the app's browser on the server. */
export function online(browser: StandInBrowser): Network {
  const requests: string[] = []
  let onTheWay = 0
  let instead: (() => Response) | undefined
  let meanwhile: (() => void | Promise<void>) | undefined

  vi.stubGlobal('fetch', async (path: string, request?: RequestInit) => {
    requests.push(`${request?.method ?? 'GET'} ${path.split('?')[0]}`)
    const during = meanwhile
    meanwhile = undefined
    onTheWay += 1
    try {
      const answer = instead ? instead() : await browser.fetch(path, request)
      await during?.()
      return answer
    } finally {
      onTheWay -= 1
    }
  })

  return {
    requests,
    cut: () =>
      void (instead = () => {
        throw new TypeError('Failed to fetch')
      }),
    answerWith: (status, body) => void (instead = () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })),
    mend: () => void (instead = undefined),
    whileNextIsOnItsWay: (what) => void (meanwhile = what),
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

/** The app comes to the front again, as when the user switches back to it. */
export const comesToTheFront = () => void fireEvent(document, new Event('visibilitychange'))
/** The browser says that the network is back. */
export const networkIsBack = () => void fireEvent(window, new Event('online'))
