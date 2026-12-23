/**
 * What the app does with the account beside showing it: the sync runs it asks for and what follows from how
 * they end. Each function talks to the server through `server.ts`, changes the device through the steps of
 * the device store, and says what the user is to hear with a notice.
 *
 * Whether a sync run may start is not decided here: a run decides that itself, from what the device store
 * holds (rule Y3). So everything here may ask for a run at any time.
 */

import { toast } from 'sonner'
import type { DeviceStep } from '../store/device'
import { deviceStore } from '../store/deviceStore'
import type { Outcome } from '../sync/run'
import { requestSync } from '../sync/sync'
import { hearing } from './decision'
import { accountRoutes } from './server'
import { nameAt } from './status'
import { keptNotice, SESSION_ENDED_NOTICE } from './texts'

/**
 * Carries a step out on the app's device. Nothing comes back when it could not be stored: the store runs
 * from memory then, and says so itself (rule D8).
 */
const carried = <T>(step: DeviceStep<T>): Promise<T | undefined> =>
  deviceStore()
    .carryOut(step)
    .catch(() => undefined)

/**
 * What the server says about the session, in answer to a run that it refused. The user is told once that
 * the session has ended (rule A8): the step that learns it says so, and every later one finds it known.
 * That is so too when another account is signed in instead: the device's own session is over, and what
 * the other account waits for is asked on the account page (rule A10).
 */
async function refused(said: Parameters<typeof hearing>[0], about: string | undefined) {
  const heard = await carried(hearing(said, about))
  if (heard?.did === 'end' || heard?.did === 'ask') toast.warning(SESSION_ENDED_NOTICE)
}

/**
 * What follows from how a run ended. `about` is the account the device was connected to when the run was
 * asked for.
 * - A delete that was dropped is told (rule Y6).
 * - No session: the session has ended (rule A8).
 * - The session is another account's: the server is asked who is signed in, and the device goes on as
 *   after a sign-in (rule Y3).
 * - Anything else, no answer among it, changes nothing (rules A8 and Y13).
 */
async function followed({ ended, kept }: Outcome, about: string | undefined) {
  for (const key of kept) toast.info(keptNotice(nameAt(deviceStore().records(), key)))
  if (ended === 'not-signed-in') await refused('no-session', about)
  if (ended === 'wrong-account') await refused(await accountRoutes().session(), about)
}

/** The outcomes that were followed up. Whoever asked for the same run gets the same outcome, as one object, and it is followed up once. */
const followedUp = new WeakSet<Outcome>()

/**
 * Asks for a sync run of the device and follows up how it ended. This is the one way the app asks for a
 * run. It always resolves, once the run has ended and nothing of it is left to do.
 */
export async function sync(): Promise<void> {
  const about = deviceStore().connected()?.account
  const outcome = await requestSync()
  if (followedUp.has(outcome)) return
  followedUp.add(outcome)
  await followed(outcome, about)
}
