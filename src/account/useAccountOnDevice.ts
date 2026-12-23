import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { deviceStore } from '../store/deviceStore'
import { useConnected, useStoreMode } from '../store/useRecords'
import { removalsHere, sync } from './account'
import { ACCOUNT_PATH } from './paths'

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

/**
 * Counts how often an account's data has gone from the device while this tab was open: the user signed out,
 * removed it, or let another account take the device over, in this tab or in another (rule A14).
 *
 * Each time the tab goes back to the Exercises list. Only the tab in which the user did it stays, if the
 * account page is still what it shows.
 */
function useAccountGone(): number {
  const account = useConnected()?.account
  const [seen, setSeen] = useState({ account, gone: 0 })
  // A device that was connected to no account loses nothing when it is connected to one.
  if (seen.account !== account) setSeen({ account, gone: seen.account === undefined ? seen.gone : seen.gone + 1 })
  const { pathname } = useLocation()
  const navigate = useNavigate()
  /** What the tab has followed up: how often the data had gone then, and how often that was its own doing. */
  const followed = useRef({ gone: 0, removals: removalsHere() })
  useEffect(() => {
    if (seen.gone === followed.current.gone) return
    const didItself = removalsHere() !== followed.current.removals
    followed.current = { gone: seen.gone, removals: removalsHere() }
    if (!(didItself && pathname === ACCOUNT_PATH)) void navigate('/exercises', { replace: true })
  }, [seen.gone, pathname, navigate])
  return seen.gone
}

/**
 * The account as the app shell has to do with it: sync is asked for when rule Y1 says so, and the tab
 * follows when an account's data goes from the device. Gives back how often that has happened. With each
 * new number the shell draws its routes anew: an editor, an edit state, a practice and any question of
 * theirs are gone then, before the tab goes to the Exercises list, so nothing holds it back or saves.
 * Call it once, in the app shell.
 */
export function useAccountOnDevice(): number {
  useSyncTriggers()
  return useAccountGone()
}
