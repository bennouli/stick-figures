import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { forgetNotations } from '../components/leastWidths'
import { dropOldKeys } from '../store/carryOver'
import { deviceStore, type Removals } from '../store/deviceStore'
import { useRemovals, useStoreMode } from '../store/useRecords'
import { resumeSignIn, sync } from './account'
import { noMoreTries, syncUntilAnswered } from './again'
import { forgetCodeStep } from './codeStep'
import { ACCOUNT_PATH } from './paths'

/** Does `what` each time the tab becomes visible. Gives back what stops that. */
function whenVisible(what: () => void) {
  const listener = () => {
    if (document.visibilityState === 'visible') what()
  }
  document.addEventListener('visibilitychange', listener)
  return () => document.removeEventListener('visibilitychange', listener)
}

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
    run()
    const stopWatching = whenVisible(run)
    const whenOnline = () => void syncUntilAnswered(sync)
    window.addEventListener('online', whenOnline)
    const stop = deviceStore().whenChanged(run)
    return () => {
      stopWatching()
      window.removeEventListener('online', whenOnline)
      stop()
      noMoreTries()
    }
  }, [mode])
}

/**
 * A sign-in whose answer never came goes on when the app is opened, when its tab becomes visible, and when the
 * browser shows the page again that it had kept (rule A2). Nothing is asked where no code was left unanswered.
 */
function useSignInGoesOn() {
  const mode = useStoreMode()
  useEffect(() => {
    if (mode !== 'stored') return
    const goOn = () => void resumeSignIn()
    const whenRestored = ({ persisted }: PageTransitionEvent) => {
      if (persisted) goOn()
    }
    goOn()
    const stopWatching = whenVisible(goOn)
    window.addEventListener('pageshow', whenRestored)
    return () => {
      stopWatching()
      window.removeEventListener('pageshow', whenRestored)
    }
  }, [mode])
}

/**
 * A code that was asked for goes with the account that the device was connected to then, whether its data was
 * removed or the device forgot it (rule A14). Every tab sees to that as it learns of it. The store tells its
 * listeners before React draws what has changed, so a page that is drawn for the device without that account
 * finds no step to begin with.
 */
function useCodeGoesWithAccount() {
  useEffect(() => {
    const connectedTo = () => deviceStore().connected()?.account
    let before = connectedTo()
    return deviceStore().subscribe(() => {
      const now = connectedTo()
      if (before !== undefined && now !== before) forgetCodeStep()
      before = now
    })
  }, [])
}

/**
 * What this version of the app or an older one keeps of the user's exercises and routines outside the device
 * store goes when an account's data goes from the device (rule A14): what this tab knows of their notation, and
 * the old keys in localStorage. The store counts a removal only once it is stored, so nothing goes too early.
 */
function useNothingStaysBeside() {
  useEffect(() => {
    let before = deviceStore().removals()
    return deviceStore().subscribe(() => {
      const now = deviceStore().removals()
      if (now === before) return
      before = now
      forgetNotations()
      dropOldKeys()
    })
  }, [])
}

/** What the app shell has to know of an account's data that goes from the device. */
export interface AccountsGone {
  /** How often that has happened on the device. Each time what the tab remembers of its addresses leads to nothing. */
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
  const removals = useRemovals()
  const { pathname, key } = useLocation()
  const navigate = useNavigate()
  const [seen, setSeen] = useState<{ removals: Removals; from?: string }>({ removals })
  if (seen.removals !== removals) {
    const stays = removals.here && pathname === ACCOUNT_PATH
    setSeen({ removals, ...(!stays && { from: key }) })
  }
  const leaving = seen.from === key
  useEffect(() => {
    if (leaving) void navigate('/exercises', { replace: true })
  }, [leaving, navigate])
  return { times: removals.times, leaving }
}

/**
 * The account as the app shell has to do with it: sync is asked for when rule Y1 says so, a sign-in whose answer never
 * came goes on, a code that was asked
 * for goes with the account, nothing of an account's data stays beside the store, and the tab follows when that data
 * goes from the device. Call it once, in the app shell.
 */
export function useAccountOnDevice(): AccountsGone {
  useSyncTriggers()
  useSignInGoesOn()
  useCodeGoesWithAccount()
  useNothingStaysBeside()
  return useAccountsGone()
}
