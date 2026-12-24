import { act } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { vi } from 'vitest'
import { OPEN_LIMIT } from '../lib/openIndexedDB'
import { createSoundSetStore, replaceSoundSetStore } from '../sounds/store/soundSetStore'
import { openDatabase } from '../store/database'
import { createDeviceStore, type DeviceStore, deviceStore, replaceDeviceStore } from '../store/deviceStore'

// The browser around the device store, as a test has it: an IndexedDB in memory, and tabs that hear each
// other. jsdom has neither. Every test starts with an empty database and with the app's store loaded from
// it (see `setup.ts`), so a test can put things into the store and open the app without waiting.

const open = new Set<TabChannel>()
/** While this is set no tab hears another, as when the tabs that would hear are asleep. */
let asleep = false
/** The browser that a channel which is opened now belongs to. Tabs hear each other within one browser only. */
let browser = {}

/**
 * A BroadcastChannel between the stores of one test. What one posts, the others of the same name hear at
 * once, which a browser does a moment later. So a test that waits for the tab that wrote, and then for the
 * tab that heard, has waited for both.
 */
export class TabChannel {
  onmessage: ((event: MessageEvent) => void) | null = null
  readonly name: string
  private readonly browser = browser
  constructor(name: string) {
    this.name = name
    open.add(this)
  }
  postMessage(data: unknown) {
    if (asleep) return
    const hears = (other: TabChannel) => other !== this && other.browser === this.browser && other.name === this.name
    for (const other of open) if (hears(other)) other.onmessage?.(new MessageEvent('message', { data }))
  }
  close() {
    open.delete(this)
  }
}

/** The other tabs a test has opened. They are closed before the next test, so that it starts alone. */
const tabs = new Set<DeviceStore>()

/** A browser that has stored nothing, with the app's store loaded from it. Before each test. */
export async function freshBrowser() {
  for (const tab of tabs) tab.close()
  tabs.clear()
  // Before the browser gets another IndexedDB: what the last test left waiting must not be stored in it.
  deviceStore().close()
  open.clear()
  asleep = false
  localStorage.clear()
  globalThis.indexedDB = new IDBFactory()
  replaceSoundSetStore(createSoundSetStore())
  replaceDeviceStore(await loaded())
}

async function loaded() {
  const store = createDeviceStore()
  await store.load()
  return store
}

/**
 * The app closed and started again: what was being written is written, and a new store is loaded from
 * what IndexedDB holds. What the old store only had in memory is gone.
 */
export async function startAgain() {
  await deviceStore().settled()
  replaceDeviceStore(await loaded())
}

/** Another tab of the same browser: a store of its own over the same database, loaded. */
export async function otherTab(): Promise<DeviceStore> {
  const tab = await loaded()
  tabs.add(tab)
  return tab
}

/**
 * Another device: a browser of its own that has stored nothing, with its own IndexedDB and its own tabs,
 * and a store loaded from it. The app's tab and its other tabs hear nothing of it, and it hears nothing of
 * them: what the two share, they share through a server.
 */
export async function otherDevice(): Promise<DeviceStore> {
  const here = { browser, indexedDB: globalThis.indexedDB }
  browser = {}
  globalThis.indexedDB = new IDBFactory()
  try {
    return await otherTab()
  } finally {
    browser = here.browser
    globalThis.indexedDB = here.indexedDB
  }
}

/**
 * Another tab that has stored what `change` told it to, while the app's tab was asleep: the app has not
 * heard of it, and is behind until it reads the store again or writes to it.
 */
export async function behindTab(change: (tab: DeviceStore) => unknown) {
  const tab = await otherTab()
  await unheardIn(tab, change)
  return tab
}

/** Has `tab` store what `change` tells it to while every other tab is asleep: none of them hears of it. */
export async function unheardIn(tab: DeviceStore, change: (tab: DeviceStore) => unknown) {
  asleep = true
  try {
    await change(tab)
    await tab.settled()
  } finally {
    asleep = false
  }
}

/** Waits until `tab` has stored what it was told, and the app has read it and drawn it. */
export const heardFrom = (tab: DeviceStore) =>
  act(async () => {
    await tab.settled()
    await deviceStore().settled()
  })

/** The app's tab is shown again after it was asleep. Resolves once it has read the store and drawn what it holds. */
export const shownAgain = () =>
  act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
    await deviceStore().settled()
  })

/** Everything IndexedDB holds at this moment, as it holds it. */
export async function inIndexedDB() {
  const database = await openDatabase(OPEN_LIMIT, () => {})
  const stored = await database.read()
  database.close()
  return stored
}

/** Puts something into one of the database's two object stores as it is, the way another version of the app could have. */
const storeIn = (store: 'records' | 'meta', put: (into: IDBObjectStore) => void) =>
  new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open('stick-figures')
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const transaction = opening.result.transaction(store, 'readwrite')
      put(transaction.objectStore(store))
      transaction.onabort = () => reject(transaction.error)
      transaction.oncomplete = () => {
        opening.result.close()
        resolve()
      }
    }
  })

/** Puts `value` among the stored records as it is, the way another version of the app could have. */
export const storeAsItIs = (value: unknown) => storeIn('records', (records) => records.put(value))

/** Puts `value` under `name` into what the device remembers beside its records, as it is. */
export const storeInMeta = (name: string, value: unknown) => storeIn('meta', (meta) => meta.put(value, name))

/** From now on nothing can be stored in this browser, until `vi.restoreAllMocks`. */
export const storesNothing = () =>
  void vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
    throw new DOMException('No room', 'QuotaExceededError')
  })
