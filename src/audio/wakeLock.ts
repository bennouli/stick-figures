import { useEffect } from 'react'

/**
 * Keeps the screen on while something sounds, the click or playback (rule C6). There is one lock for all who
 * ask, and it is given back when the last of them is done. It is best effort: a browser may have none, or refuse it.
 */

let holders = 0
let lock: WakeLockSentinel | null = null
/** Goes up whenever a lock is asked for or none is needed any more, so that one that is granted later than that is given back. */
let turn = 0

/** Keeps the screen on until the returned function is called. */
function keepAwake(): () => void {
  if (holders++ === 0) {
    document.addEventListener('visibilitychange', askAgain)
    void ask()
  }
  return () => {
    if (--holders > 0) return
    document.removeEventListener('visibilitychange', askAgain)
    turn++
    void lock?.release()
    lock = null
  }
}

async function ask() {
  const mine = ++turn
  try {
    const granted = await navigator.wakeLock?.request('screen')
    if (mine === turn) lock = granted ?? null
    else void granted?.release()
  } catch {
    // The screen may go dark then.
  }
}

/** The browser takes the lock away while the page is hidden, and does not give it back by itself. */
function askAgain() {
  if (document.visibilityState === 'visible' && (!lock || lock.released)) void ask()
}

/** Keeps the screen on while `awake`. */
export function useKeepAwake(awake: boolean) {
  useEffect(() => (awake ? keepAwake() : undefined), [awake])
}
