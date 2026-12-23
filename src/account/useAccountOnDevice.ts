import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { deviceStore } from '../store/deviceStore'
import { useConnected, useRecords, useStoreMode } from '../store/useRecords'
import { removalsHere, sync } from './account'
import { noMoreTries, syncUntilAnswered } from './again'
import { dataGone, type Seen } from './gone'
import { ACCOUNT_PATH } from './paths'

/**
 * Asks for a sync run whenever rule Y1 says so: when the app opens, when it becomes visible again, when
 * the network comes back, and after every save or delete of this tab. Signing in asks for its own. The run for
 * the network that came back is tried again when it gets no answer.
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
    const whenOnline = () => void syncUntilAnswered(sync)
    window.addEventListener('online', whenOnline)
    const stop = deviceStore().whenChanged(run)
    return () => {
      document.removeEventListener('visibilitychange', whenVisible)
      window.removeEventListener('online', whenOnline)
      stop()
      noMoreTries()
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
 * list. Only the tab in which the user did it stays, if the account page is still what it shows. A device
 * that forgets a deleted account keeps what it holds, and no tab moves (rule A17).
 */
function useAccountsGone(): AccountsGone {
  const connected = useConnected()
  const held = useRecords()
  const { pathname, key } = useLocation()
  const navigate = useNavigate()
  const removals = removalsHere()
  const [seen, setSeen] = useState<Seen & { removals: number; times: number; from?: string }>({ connected, held, removals, times: 0 })
  if (seen.connected !== connected || seen.held !== held) {
    const now = { connected, held }
    const stays = removals !== seen.removals && pathname === ACCOUNT_PATH
    // A removal of this tab's is counted before it shows: what else changes until then leaves it to be found.
    const sees = { ...now, removals: seen.connected?.account === connected?.account ? seen.removals : removals }
    setSeen(dataGone(seen, now) ? { ...sees, times: seen.times + 1, ...(!stays && { from: key }) } : { ...seen, ...sees })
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
