import { useSyncExternalStore } from 'react'
import { deviceStore } from './deviceStore'

const subscribe = (listener: () => void) => deviceStore().subscribe(listener)
const records = () => deviceStore().records()

/** The records of the app's device store, as they are shown now. The component is drawn again when they change. */
export const useRecords = () => useSyncExternalStore(subscribe, records)
