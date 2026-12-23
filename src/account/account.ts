/**
 * What the app does with the account beside showing it: the sync runs it asks for and what follows from how
 * they end. Each function talks to the server through `server.ts`, changes the device through the steps of
 * the device store, and says what the user is to hear with a notice.
 *
 * Whether a sync run may start is not decided here: a run decides that itself, from what the device store
 * holds (rule Y3). So everything here may ask for a run at any time.
 */

import { toast } from 'sonner'
import type { Connected, DeviceStep } from '../store/device'
import { deviceStore } from '../store/deviceStore'
import type { RecordKey } from '../store/record'
import type { Outcome } from '../sync/run'
import { requestSync } from '../sync/sync'
import { askedFor, type CodeStep, type Deleting } from './codeStep'
import { askingToDelete, declining, hearing, lettingBe, type Removal, removingData, type Said, signingOut, takingOver } from './decision'
import { accountRoutes, type Asked, type Deleted, type Entered, type SignedOut, type Unanswered } from './server'
import { addedTo, nameAt } from './status'
import { addedNotice, keptNotice, SESSION_ENDED_NOTICE } from './texts'

/**
 * Carries a step out on the app's device. Nothing comes back when it could not be stored: the store runs
 * from memory then, and says so itself (rule D8).
 */
const carried = <T>(step: DeviceStep<T>): Promise<T | undefined> =>
  deviceStore()
    .carryOut(step)
    .catch(() => undefined)

/**
 * The sign-out or the request to delete the account that this tab has asked for last, settled once it is over.
 * Between the server ending the session and the device forgetting the account, a run finds no session. That is
 * no ending to tell the user of. Nor does it say that the account is gone, before the request to delete it was
 * answered itself (rule A19). So what the server says of the session waits.
 */
let leaving: Promise<unknown> = Promise.resolve()

/**
 * What the server says about the session, in answer to a run that it refused. The user is told once that
 * the session has ended (rule A8): the step that learns it says so, and every later one finds it known.
 * That is so too when another account is signed in instead: the device's own session is over, and what
 * the other account waits for is asked on the account page (rule A10).
 */
async function refused(said: Said, about: string | undefined) {
  await leaving
  const heard = await carried(hearing(said, about))
  if (heard?.did === 'end' || heard?.did === 'ask') toast.warning(SESSION_ENDED_NOTICE)
}

/**
 * What follows from how a run ended. `about` is the account the device was connected to when the run was
 * asked for, and what it knew of its session then.
 * - A delete that was dropped is told (rule Y6).
 * - No session: the session has ended (rule A8).
 * - The session is another account's: the server is asked who is signed in, and the device goes on as
 *   after a sign-in (rule Y3).
 * - The run went through, and the device had asked for the account to be deleted before it: the session holds,
 *   so the request never arrived (rule A19).
 * - Anything else, no answer among it, changes nothing (rules A8 and Y13).
 */
async function followed({ ended, kept }: Outcome, about: Connected | undefined) {
  for (const key of kept) toast.info(keptNotice(nameAt(deviceStore().records(), key)))
  if (ended === 'not-signed-in') await refused('no-session', about?.account)
  if (ended === 'wrong-account') await refused(await accountRoutes().session(), about?.account)
  if (ended === 'synced' && about?.session === 'asked') await carried(hearing({ account: { id: about.account, email: about.email } }, about.account))
}

/** The outcomes that were followed up. Whoever asked for the same run gets the same outcome, as one object, and it is followed up once. */
const followedUp = new WeakSet<Outcome>()

/**
 * Asks for a sync run of the device and follows up how it ended. This is the one way the app asks for a
 * run. It always resolves, once the run has ended and nothing of it is left to do.
 */
export async function sync(): Promise<void> {
  const about = deviceStore().connected()
  const outcome = await requestSync()
  if (followedUp.has(outcome)) return
  followedUp.add(outcome)
  await followed(outcome, about)
}

/**
 * Asks for a code to be sent to an address (rule A1). Gives the step that follows, when it was sent. `deleting`
 * is given when it is entered to delete an account (rule A16).
 */
export async function requestCode(email: string, deleting?: Deleting): Promise<{ ok: true; step: CodeStep } | Extract<Asked, { ok: false }>> {
  const now = Date.now()
  const asked = await accountRoutes().askForCode(email)
  return asked.ok ? { ok: true, step: askedFor(email, now, deleting) } : asked
}

/** The first sync run after signing in, and the notice of how many of the records `made` without an account it added to the account (rule A11). */
async function firstSync(made: RecordKey[]) {
  await sync()
  const added = addedNotice(addedTo(deviceStore().records(), made))
  if (added) toast.success(added)
}

/** How signing in on this device went: how entering the code did, or that the device could not take the account and is signed in to it nonetheless. */
export type SignedIn = Entered | { ok: false; why: 'not-signed-out' }

/**
 * Enters the code that an address was sent. With the right one the browser is signed in, and the device
 * makes of that what `decision.ts` says: it is connected and syncs for the first time, its session
 * resumes, or the account waits for the user's answer (rules A2, A9 and A10).
 *
 * A device that cannot take the account, because its store fails just then or holds what no step leaves, is
 * signed out again. `not-available` says that signing in is not available on it, `not-signed-out` that the
 * new session could not be ended either.
 */
export async function signIn(email: string, code: string): Promise<SignedIn> {
  const entered = await accountRoutes().enterCode(email, code)
  if (!entered.ok) return entered
  const heard = await carried(hearing({ account: entered.account }))
  if (heard === undefined || heard.did === 'refused') {
    const { ok: ended } = await accountRoutes().signOut()
    return { ok: false, why: ended ? 'not-available' : 'not-signed-out' }
  }
  if (heard.did === 'connect') void firstSync(heard.made)
  if (heard.did === 'resume') void sync()
  return entered
}

let removals = 0

/** How often this tab itself has removed an account's data from the device. Any other tab has to follow when that happens (rule A14). */
export const removalsHere = () => removals

/**
 * How removing an account's data from the device went. When it did not, everything is still there. `more`: more
 * would have been lost than the user was told (rule A13). `not-removed`: it could not be stored (rule A14).
 */
export type RemovedHere = { ok: true } | { ok: false; why: 'more' | 'not-removed' }

/** Carries out a step that removes an account's data from the device, and says what it did. */
async function removed(step: DeviceStep<Removal>): Promise<Removal | 'not-removed'> {
  // Counted before the store shows it: whoever looks then has to know whose doing it was.
  removals += 1
  const did = (await carried(step)) ?? 'not-removed'
  // Nothing was removed here: the next removal is not this tab's doing for that.
  if (did !== 'removed') removals -= 1
  return did
}

const cameOf = (did: Removal | 'not-removed'): RemovedHere => (did === 'more' || did === 'not-removed' ? { ok: false, why: did } : { ok: true })

/** Removes the account's data from the device without asking the server (rule P5). `told` is how many changes the user was told are lost with it. */
export const removeFromDevice = async (told: number): Promise<RemovedHere> => cameOf(await removed(removingData(told)))

/**
 * Signs out (rules A12 to A14): the server ends the session, and then the account's data is removed from
 * the device. If the server does not say that it ended the session, nothing is removed. `told` is how many
 * changes the user was told are lost. If there are more when the server has answered, nothing is removed
 * either: the session has ended, which the account page says. A device that cannot store the removal finds the
 * session ended with its first sync run once the app is opened again (rule A8).
 */
export function signOut(told: number): Promise<SignedOut | RemovedHere> {
  const over = accountRoutes()
    .signOut()
    .then(async (answer) => (answer.ok ? cameOf(await removed(signingOut(told))) : answer))
  leaving = over
  return over
}

/**
 * The user lets the account that waits take the device over (rule A10): the earlier account's data goes, and
 * the device, which holds nothing then, syncs as after a first sign-in. `told` is how many changes the user
 * was told are lost.
 */
export async function takeOver(told: number): Promise<RemovedHere> {
  const did = await removed(takingOver(told))
  if (did === 'removed') void sync()
  return cameOf(did)
}

/**
 * The user turns the account that waits away (rule A10). Like signing out it needs the server: only once the
 * server has ended the new session does nobody wait, and the device is as it was. Otherwise nothing changes
 * and the account goes on waiting, so that no session is left over that the device says nothing of.
 */
export async function turnAway(): Promise<SignedOut> {
  const answer = await accountRoutes().signOut()
  if (answer.ok) await carried(declining)
  return answer
}

/**
 * How asking for the account to be deleted went, on this device. `ok`: the account is gone, and the device has
 * forgotten it. `old-session`: a new code has to be entered first (rule A16). `more-swaps`: the user has to
 * be told first that more is discarded. `not-forgotten`: the account is gone, and the device could not store
 * that. It learns it again with its next sync run (rule A19). `no-session`: the session has ended, so the
 * account was not deleted. With any other reason the device is as it was, and with `no-answer` it does not
 * know what became of the account.
 */
export type DeletedHere = { ok: true } | { ok: false; why: Unanswered | 'old-session' | 'more-swaps' | 'not-forgotten' | 'no-session' }

/**
 * What the answer to a request to delete the account says of it. Whether the device had `asked` before makes a
 * difference to having no session: only an earlier request can be why there is none (rule A19).
 */
function saidBy(answer: Deleted, asked: 'asked' | 'asked-again'): Said {
  if (answer.ok) return 'deleted'
  if (answer.why === 'no-session') return asked === 'asked-again' ? 'no-session' : 'no-session-to-delete'
  return answer.why === 'no-answer' ? 'no-answer' : 'not-deleted'
}

async function deleted(account: string, told: number): Promise<DeletedHere> {
  const asking = await carried(askingToDelete(account, told))
  if (asking !== 'asked' && asking !== 'asked-again') return { ok: false, why: asking === 'more' ? 'more-swaps' : 'not-available' }
  const answer = await accountRoutes().deleteAccount()
  // A run that the server answered before this request may have said meanwhile that it never arrived. What this
  // step answers says nothing: the device has asked by now in any case.
  await carried(askingToDelete(account))
  const said = saidBy(answer, asking)
  const heard = await carried(hearing(said, account))
  if (!answer.ok && said !== 'no-session') return { ok: false, why: answer.why }
  return heard ? { ok: true } : { ok: false, why: 'not-forgotten' }
}

/**
 * Deletes the account at the server, and makes the device forget it (rules A15 to A17). `told` is how many
 * swaps the user was told are discarded with it.
 *
 * The device remembers that it has asked before it asks, and does not ask when it cannot remember that. So a
 * lost answer is found out with the next word of the server's on the session (rule A19). No session is such a
 * word here, too, when an earlier answer was lost. Otherwise nothing was deleted, and the session has ended.
 */
export function deleteAccount(account: string, told: number): Promise<DeletedHere> {
  const over = deleted(account, told)
  leaving = over
  return over
}

/** The user has read that the account was not deleted, and does not ask again (rule A19). */
export const letBe = (): Promise<void> => carried(lettingBe)
