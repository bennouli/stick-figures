import { forceCloseDatabase } from 'fake-indexeddb'
import { vi } from 'vitest'
import type { DeviceStore } from '../store/deviceStore'
import { otherTab, startAgain } from './tabs'

// A browser that drops the app's connection to IndexedDB, as browsers do to an app in the background. The
// database itself is as it was: whoever opens it again finds everything.

/** How a transaction ends together with its connection. */
type Ending =
  /** It is aborted: nothing of it is stored. */
  | 'aborted'
  /** All of it is stored, and the app hears that it is not: the connection went between the two. */
  | 'stored and not said'

/** The version of the database that a newer version of the app needs. */
const NEWER = 2

export interface Connection {
  /** The connection is dropped now, while nothing is going on. */
  drop(): void
  /** The connection is dropped while a transaction is running: the next one, or the one after so many others. */
  dropDuring(ending: Ending, after?: number): void
  /** The same for the connection that the app opens next. */
  dropNext(ending: Ending, after?: number): void
  /** Does `then` as soon as the browser tells the app that a newer version needs to change the database. */
  whenNewer(then: () => void): void
  /** How often the app has opened the database since it was started. */
  opened(): number
  /** From now on opening the database fails, or once it was opened so many times more. */
  refuse(after?: number): void
  /** From now on nobody who opens the database gets an answer, until `answer` is called. */
  hold(): void
  /** Opening works again, and whoever waits for an answer gets it. */
  answer(): void
}

/** What a transaction does that ends like this with its connection. */
const ends: Record<Ending, (transaction: IDBTransaction) => void> = {
  // Its requests are made by then, and none is answered yet.
  aborted: (transaction) => queueMicrotask(() => transaction.abort()),
  'stored and not said': (transaction) => {
    Object.defineProperty(transaction, 'oncomplete', { set: () => {} })
    transaction.addEventListener('complete', () => transaction.onabort?.(new Event('abort')))
  },
}

/**
 * The app started again in a browser whose connections to IndexedDB the test can break. `vi.restoreAllMocks`
 * gives the browser back. Only the app's own connection is dropped: another tab has one of its own. The next
 * one that is opened after a drop is taken for the app's.
 */
export async function breakableConnection(): Promise<Connection> {
  const factory = globalThis.indexedDB
  const really = factory.open.bind(factory)
  /** The app's connection. None: it is dropped, and the app has not opened another yet. */
  let connection: IDBDatabase | undefined
  let opened = 0
  let held: Array<() => void> | undefined
  /** What becomes of the next connection as soon as it is there. */
  let next: ((connection: IDBDatabase) => void) | undefined
  /** How many times more the database can be opened. */
  let left = Number.POSITIVE_INFINITY

  vi.spyOn(factory, 'open').mockImplementation((name, version) => {
    if (version === NEWER) return really(name, version)
    opened += 1
    if (left-- <= 0) throw new DOMException('Internal error opening backing store for indexedDB.open.', 'UnknownError')
    const request = really(name, version)
    request.addEventListener('success', (event) => {
      if (!connection) {
        connection = request.result
        next?.(connection)
        next = undefined
      }
      if (!held) return
      // The app hears of it later, from the same request.
      const { onsuccess } = request
      request.onsuccess = null
      held.push(() => onsuccess?.call(request, event))
    })
    return request
  })
  await startAgain()
  opened = 0

  /** The app has no connection from now on, or from the end of what is running on it. */
  const dropped = () => {
    if (!connection) throw new Error('The app has no connection that could be dropped')
    const lost = connection
    connection = undefined
    return lost
  }

  const dropsDuring = (lost: IDBDatabase, ending: Ending, after: number) => {
    const transact = lost.transaction.bind(lost)
    let before = after
    // This connection's own, in place of every connection's: it is of no use to anybody afterwards.
    lost.transaction = (...args) => {
      const transaction = transact(...args)
      if (before-- > 0) return transaction
      ends[ending](transaction)
      forceCloseDatabase(lost as never)
      return transaction
    }
  }

  return {
    drop: () => forceCloseDatabase(dropped() as never),
    dropDuring: (ending, after = 0) => dropsDuring(dropped(), ending, after),
    dropNext: (ending, after = 0) =>
      void (next = (opened) => {
        connection = undefined
        dropsDuring(opened, ending, after)
      }),
    whenNewer: (then) => connection?.addEventListener('versionchange', then),
    opened: () => opened,
    refuse: (after = 0) => void (left = after),
    hold: () => void (held = []),
    answer() {
      left = Number.POSITIVE_INFINITY
      const waiting = held ?? []
      held = undefined
      for (const hears of waiting) hears()
    },
  }
}

/**
 * A newer version of the app is opened in another tab, and needs to change the database. Resolves once the
 * browser lets it, which is when no other tab has the database open any more, and gives its connection.
 */
export const newerVersion = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open('stick-figures', NEWER)
    opening.onsuccess = () => resolve(opening.result)
    opening.onerror = () => reject(opening.error)
  })

/**
 * Another tab with the newer version of the app, once it has changed the database: a store like the app's own,
 * over the database as the app itself can no longer open it.
 */
export async function newerTab(): Promise<DeviceStore> {
  const changed = await newerVersion()
  changed.close()
  const factory = globalThis.indexedDB
  const really = factory.open.bind(factory)
  const opening = vi.spyOn(factory, 'open').mockImplementation((name) => really(name, NEWER))
  try {
    return await otherTab()
  } finally {
    opening.mockRestore()
  }
}

/** The stored records as the newer version of the app finds them. */
export const recordsIn = (database: IDBDatabase) =>
  new Promise<unknown[]>((resolve) => {
    const reading = database.transaction('records').objectStore('records').getAll()
    reading.onsuccess = () => resolve(reading.result)
  })
