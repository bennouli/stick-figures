import { useEffect } from 'react'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { type DeviceStore, deviceStore, type Mode } from '../store/deviceStore'
import { useStoreMode } from '../store/useRecords'
import { Button } from '../ui/Button'

/** What the notice says when the browser cannot store data (rule D8). */
const CANNOT_STORE = 'This browser does not let the app save your changes. They are lost when you close it.'

/** What the notice says when a newer version of the app has the database (rule D8). */
const OUTDATED = 'A newer version of Stick Figures is open in another tab. Reload to keep saving your changes.'

/** The notice of a store that does not store, by its mode. */
const NOTICES: Partial<Record<Mode, () => string | number>> = {
  memory: () => toast.warning(CANNOT_STORE),
  outdated: () =>
    toast.warning(OUTDATED, {
      // Only a reload helps, so it stays until then, and taps go through it to what it covers (rule P7).
      duration: Number.POSITIVE_INFINITY,
      style: { pointerEvents: 'none' },
      action: (
        <Button variant="primary" className="min-h-11 px-4 font-semibold" style={{ pointerEvents: 'auto' }} onClick={() => window.location.reload()}>
          Reload
        </Button>
      ),
    }),
}

/** The notice that each store has given, with the mode it is about, for as long as the store is in it. */
const given = new WeakMap<DeviceStore, { mode: Mode; notice: string | number }>()

/**
 * Says that changes are lost when the app is closed, as soon as the device store does not store them any
 * more: once, however often the app is drawn. The notice goes when that does not hold any more (rule D8). A
 * store that fails after that says so once more: the user has seen the notice go.
 */
function useStoreNotice() {
  const mode = useStoreMode()
  useEffect(() => {
    const store = deviceStore()
    const last = given.get(store)
    if (last?.mode === mode) return
    if (last) toast.dismiss(last.notice)
    const give = NOTICES[mode]
    if (give) given.set(store, { mode, notice: give() })
    else given.delete(store)
  }, [mode])
}

/**
 * The app's notices: short messages that appear at the edge of the screen and go away by themselves. A
 * notice never needs an answer and blocks nothing (rule P7). They appear at the top, below the header.
 * Put it once into the app shell.
 */
export function Notices() {
  useStoreNotice()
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
