import { useSyncExternalStore } from 'react'

function subscribe(listener: () => void) {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

/** Whether the browser says that it has a network connection. A request can still fail when it says yes. */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine)
