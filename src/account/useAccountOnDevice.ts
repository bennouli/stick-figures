import { useEffect, useState } from 'react'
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

/** What the app shell has to know of an account's data that goes from the device. */
export interface AccountsGone {
  /** How often that has happened while this tab was open. What the tab remembers of its addresses leads to nothing then. */
  times: number
  /**
   * The tab is on its way to the Exercises list. Nothing is drawn at the address it leaves: an editor, an edit
   * state or a practice is gone with every question it had, so nothing holds the tab back, saves, or leads
   * somewhere else because what the address names is not there any more.
   */
  leaving: boolean
}

/**
 * Follows when an account's data goes from the device: the user signed out, removed it, or let another
 * account take the device over, in this tab or in another (rule A14). The tab goes back to the Exercises
 * list. Only the tab in which the user did it stays, if the account page is still what it shows.
 */
function useAccountsGone(): AccountsGone {
  const account = useConnected()?.account
  const { pathname, key } = useLocation()
  const navigate = useNavigate()
  const removals = removalsHere()
  const [seen, setSeen] = useState<{ account?: string; removals: number; times: number; from?: string }>({ account, removals, times: 0 })
  if (seen.account !== account) {
    // A device that was connected to no account loses nothing when it is connected to one.
    const gone = seen.account !== undefined
    const stays = removals !== seen.removals && pathname === ACCOUNT_PATH
    setSeen({ account, removals, times: seen.times + (gone ? 1 : 0), ...(gone && !stays && { from: key }) })
  }
  const leaving = seen.from === key
  useEffect(() => {
    if (leaving) void navigate('/exercises', { replace: true })
  }, [leaving, navigate])
  return { times: seen.times, leaving }
}

/**
 * The account as the app shell has to do with it: sync is asked for when rule Y1 says so, and the tab
 * follows when an account's data goes from the device. Call it once, in the app shell.
 */
export function useAccountOnDevice(): AccountsGone {
  useSyncTriggers()
  return useAccountsGone()
}
