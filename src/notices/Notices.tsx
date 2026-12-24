import { type CSSProperties, useEffect } from 'react'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { type DeviceStore, deviceStore } from '../store/deviceStore'
import { useStoreMode } from '../store/useRecords'

/** What the notice says when the browser cannot store data (rule D8). */
const CANNOT_STORE = 'This browser does not let the app save your changes. They are lost when you close it.'

/** The notice that each store has given, for as long as the store does not store. */
const given = new WeakMap<DeviceStore, string | number>()

/**
 * Says that changes are lost when the app is closed, as soon as the device store does not store them any
 * more: once, however often the app is drawn. The notice goes when that does not hold any more (rule D8). A
 * store that fails after that says so once more: the user has seen the notice go. That a newer version of the
 * app has the database is no notice: `OutdatedBar` says it.
 */
function useStoreNotice() {
  const mode = useStoreMode()
  useEffect(() => {
    const store = deviceStore()
    const last = given.get(store)
    if (mode === 'memory') {
      if (last === undefined) given.set(store, toast.warning(CANNOT_STORE))
    } else if (last !== undefined) {
      toast.dismiss(last)
      given.delete(store)
    }
  }, [mode])
}

/**
 * Where the notices are: at the very top, over the tabs, or over the routine's name while practising. They
 * begin at the left and end before the editor's Undo, Redo and Save, which are in the same row on a wide
 * screen. On a narrower one these are in the row below, which starts 4.75rem from the top.
 */
const PLACE = { top: 'calc(env(safe-area-inset-top) + 0.5rem)', left: 'var(--page-pad-left)', right: 'var(--page-pad-right)' }
const LAYOUT = { '--width': '37rem', pointerEvents: 'none' } as CSSProperties
/** One notice: as wide as its text, and low enough to stay above the row below. */
const NOTICE = { width: 'fit-content', maxWidth: 'min(100%, 100vw - var(--page-pad-left) - var(--page-pad-right))', padding: '0.625rem 1rem' }

/**
 * The app's notices: short messages that appear at the top edge of the screen and go away by themselves. A
 * notice never needs an answer and blocks nothing: whatever the user does with the pointer goes through it to
 * what is below, so that resting there does not keep it either (rule P7). Only a button that it has takes
 * taps. Put it once into the app shell.
 */
export function Notices() {
  useStoreNotice()
  return (
    <Toaster
      position="top-left"
      // Long enough to read two sentences.
      duration={8000}
      offset={PLACE}
      mobileOffset={PLACE}
      // Of several at once the newest is in front. The others show only their edge, above the row below, too.
      gap={3}
      style={LAYOUT}
      toastOptions={{ style: NOTICE, actionButtonStyle: { pointerEvents: 'auto' } }}
    />
  )
}
