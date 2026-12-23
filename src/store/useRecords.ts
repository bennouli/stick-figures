import { useSyncExternalStore } from 'react'
import { deviceStore } from './deviceStore'

const subscribe = (listener: () => void) => deviceStore().subscribe(listener)
const records = () => deviceStore().records()
const mode = () => deviceStore().mode()
const connected = () => deviceStore().connected()
const removals = () => deviceStore().removals()

/** The records of the app's device store, as they are shown now. The component is drawn again when they change. */
export const useRecords = () => useSyncExternalStore(subscribe, records)

/** Where the app's device store keeps what it shows: in IndexedDB, or in memory only (rule D8). */
export const useStoreMode = () => useSyncExternalStore(subscribe, mode)

/** The account the app's device is connected to, with what the device knows of its session. Nothing: no account. */
export const useConnected = () => useSyncExternalStore(subscribe, connected)

/** How often an account's data was removed from the app's device. */
export const useRemovals = () => useSyncExternalStore(subscribe, removals)
