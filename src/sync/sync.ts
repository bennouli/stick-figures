/**
 * Asking for a sync run (rule Y2): one run at a time for the device, across all its tabs, and one more run
 * after a run that was going on when it was asked for.
 *
 * Who asks, and when (rule Y1), is not decided here.
 */

import { type DeviceStore, deviceStore } from '../store/deviceStore'
import { type Outcome, runOnce } from './run'
import { type SyncRoutes, serverOverTheNetwork } from './server'

/** The name of the Web Lock that a run holds. Every tab of the app in one browser asks for the same one. */
const LOCK = 'stick-figures.sync'

/** What a run needs of the browser's Web Locks: `run` is carried out once nobody else holds the lock `name`, which is given back when it settles. */
export interface Locks {
  request<T>(name: string, run: () => Promise<T>): Promise<T>
}

/**
 * Locks that hold among those who share them, which in a browser without Web Locks is one tab. There two
 * tabs can sync at once, which costs requests and loses nothing: every step of a run is made to what
 * IndexedDB holds at that moment, and a mutation that is sent twice is answered twice with the same
 * (rule S7).
 */
export function tabLocks(): Locks {
  const last = new Map<string, Promise<unknown>>()
  return {
    request(name, run) {
      const held = (last.get(name) ?? Promise.resolve()).then(run)
      // Whoever comes next waits until this one has settled, however it settles.
      last.set(
        name,
        held.catch(() => {}),
      )
      return held
    },
  }
}

/** The browser's own Web Locks, when it has them. */
const browsersLocks = (): Locks | undefined => ('locks' in navigator ? { request: (name, run) => navigator.locks.request(name, run) } : undefined)

export interface Sync {
  /**
   * Asks for a sync run of the device. It resolves with how the run that covers this request ended: a run
   * that had not started when it was asked for, or else one more run after the one that was going on.
   * Whoever asks for the same run gets the same outcome, as one object.
   */
  request(): Promise<Outcome>
}

/**
 * The sync of one device, for one tab: `store` gives the tab's device store, `server` is where it syncs.
 * `locks` are the browser's Web Locks unless others are given.
 */
export function createSync({ store, server, locks }: { store: () => DeviceStore; server: SyncRoutes; locks?: Locks }): Sync {
  const own = tabLocks()
  /** The run that has been asked for and has not started: it waits for the lock. It covers every request until it starts. */
  let waiting: Promise<Outcome> | undefined

  /** Carries a run out under the lock. A browser that refuses its lock is like one that has none: the run takes the tab's own. */
  const underLock = (run: () => Promise<Outcome>) => (locks ?? browsersLocks() ?? own).request(LOCK, run).catch(() => own.request(LOCK, run))

  return {
    request() {
      waiting ??= underLock(() => {
        // From here on the run reads what the device holds. What changes after this needs another run.
        waiting = undefined
        return runOnce(store(), server)
      })
      return waiting
    },
  }
}

const app = createSync({ store: deviceStore, server: serverOverTheNetwork() })

/**
 * Asks for a sync run of this device with the account it is connected to (see `Sync.request`). A device
 * that is connected to no account does not run, and neither does one whose store runs from memory.
 */
export const requestSync = (): Promise<Outcome> => app.request()
