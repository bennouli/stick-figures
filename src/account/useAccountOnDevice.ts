import { useEffect } from 'react'
import { deviceStore } from '../store/deviceStore'
import { useStoreMode } from '../store/useRecords'
import { sync } from './account'

/**
 * Asks for a sync run whenever rule Y1 says so: when the app opens, when it becomes visible again, when
 * the network comes back, and after every save or delete of this tab. Signing in asks for its own.
 *
 * It asks on every device. Whether a run starts is decided by the run, from what the device store holds
 * (rule Y3): a device that is not connected, or whose session has ended, sends nothing.
 */
function useSyncTriggers() {
  const mode = useStoreMode()
  useEffect(() => {
    // A store that is not loaded yet, or that stores nothing, has nothing a run could read.
    if (mode !== 'stored') return
    const run = () => void sync()
    const whenVisible = () => {
      if (document.visibilityState === 'visible') run()
    }
    run()
    document.addEventListener('visibilitychange', whenVisible)
    window.addEventListener('online', run)
    const stop = deviceStore().whenChanged(run)
    return () => {
      document.removeEventListener('visibilitychange', whenVisible)
      window.removeEventListener('online', run)
      stop()
    }
  }, [mode])
}

/** The account as the app shell has to do with it: sync is asked for when rule Y1 says so. Call it once, in the app shell. */
export function useAccountOnDevice() {
  useSyncTriggers()
}
