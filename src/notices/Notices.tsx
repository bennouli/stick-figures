import { useEffect } from 'react'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { type DeviceStore, deviceStore } from '../store/deviceStore'
import { useStoreMode } from '../store/useRecords'

/** What the notice says when the browser cannot store data (rule D8). */
const CANNOT_STORE = 'This browser does not let the app save your changes. They are lost when you close it.'

/** The notice of each store that has said that it cannot store, for as long as that holds. */
const said = new WeakMap<DeviceStore, string | number>()

/**
 * Says that changes are lost when the app is closed, as soon as the device store runs from memory: once,
 * however often the app is drawn. The notice goes when everything is stored again (rule D8). A store that
 * fails after that says so once more: the user has seen the notice go.
 */
function useCannotStoreNotice() {
  const mode = useStoreMode()
  useEffect(() => {
    const store = deviceStore()
    const notice = said.get(store)
    if (mode === 'memory' && notice === undefined) said.set(store, toast.warning(CANNOT_STORE))
    if (mode === 'stored' && notice !== undefined) {
      said.delete(store)
      toast.dismiss(notice)
    }
  }, [mode])
}

/**
 * The app's notices: short messages that appear at the edge of the screen and go away by themselves. A
 * notice never needs an answer and blocks nothing (rule P7). They appear at the top, below the header.
 * Put it once into the app shell.
 */
export function Notices() {
  useCannotStoreNotice()
  return (
    <Toaster
      position="top-center"
      // Long enough to read two sentences.
      duration={8000}
      // Below the header, which has one row on a wide screen and two on a phone.
      offset={{ top: 'calc(env(safe-area-inset-top) + 5rem)' }}
      mobileOffset={{ top: 'calc(env(safe-area-inset-top) + 8.5rem)' }}
    />
  )
}
