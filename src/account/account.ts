/**
 * What the app does with the account beside showing it: the sync runs it asks for and what follows from how
 * they end. Each function talks to the server through `server.ts`, changes the device through the steps of
 * the device store, and says what the user is to hear with a notice.
 *
 * Whether a sync run may start is not decided here: a run decides that itself, from what the device store
 * holds (rule Y3). So everything here may ask for a run at any time.
 */

import { toast } from 'sonner'
import { type Account, type Connected, type DeviceStep, type Done, holds, type Remembered } from '../store/device'
import { deviceStore } from '../store/deviceStore'
import type { RecordKey } from '../store/record'
import type { Ended, Outcome } from '../sync/run'
import { requestRun } from './again'
import { askedFor, type CodeStep, codeStepAt, forgetCodeStep, forgetEntering, isUnanswered, rememberEntering } from './codeStep'
import { askingToDelete, declining, type Heard, hearing, lettingBe, type Removal, removingData, type Said, signingOut, takingOver, unlessRemovedSince } from './decision'
import { freshIds } from './freshIds'
import { accountRoutes, type Asked, type Deleted, type Entered, type SignedOut, type Unanswered } from './server'
import { addedTo, nameAt } from './status'
import { ACCOUNT_DELETED_NOTICE, addedNotice, keptNotice, SESSION_ENDED_NOTICE } from './texts'

/**
 * Carries a step out on the app's device. Nothing comes back when it could not be stored: the store runs
 * from memory then, and says so itself (rule D8).
 */
const carried = <T>(step: DeviceStep<T>): Promise<T | undefined> =>
  deviceStore()
    .carryOut(step)
    .catch(() => undefined)

/**
 * What the device remembers of its account, as IndexedDB holds it now, asked before the server is asked for
 * anything that the device has to follow: signing out ends the session, and then the account's data has to go.
 * Nothing comes back when the device can store nothing. A tab whose connection to the database was lost opens it
 * again for this (rule D8), and one that is outdated cannot. Then the server is not to be asked, or it would do
 * what the device cannot (rule A14).
 */
const rememberedNow = () =>
  carried((device): Done<Pick<Remembered, 'connected'> & { removals: number }> => ({ changes: [], answer: { connected: device.remembered.connected, removals: device.removals } }))

/** What comes of a request that is not made, as the device could store nothing of what it brings. */
const NOT_STORING = { ok: false, why: 'not-available' } as const

/**
 * The sign-out or the request to delete the account that this tab has asked for last, settled once it is over.
 * Between the server ending the session and the device forgetting the account, a run finds no session. That is
 * no ending to tell the user of. Nor does it say that the account is gone, before the request to delete it was
 * answered itself (rule A19). So what the server says of the session waits.
 */
let leaving: Promise<unknown> = Promise.resolve()

/**
 * What the server says about the session when the user did not just sign in: the device makes of it what
 * `decision.ts` says, which this gives back. Nothing comes back when it could not be stored.
 *
 * The user is told once that the session has ended (rule A8): the step that learns it says so, and every later
 * one finds it known. That is so too when another account is signed in instead: the device's own session is
 * over, and what the other account waits for is asked on the account page (rule A10). An account that the
 * device was connected to instead of its own syncs for the first time (rule A18).
 *
 * That the device has forgotten its account, because the user asked for that to be deleted, is told by the tab
 * that made it forget, whenever it finds out (rules A17 and A19).
 */
async function hear(said: Said, about: string | undefined): Promise<Heard | undefined> {
  const heard = await carried(hearing(said, freshIds(), about))
  if (heard?.did === 'end' || heard?.did === 'ask') toast.warning(SESSION_ENDED_NOTICE)
  if (heard?.did === 'connect') void firstSync(heard.made)
  if (heard?.did === 'forget') toast.success(ACCOUNT_DELETED_NOTICE)
  return heard
}

/** What the server says about the session, in answer to a run that it refused. */
async function refused(said: Said, about: string | undefined) {
  await leaving
  await hear(said, about)
}

/**
 * What the server said of the session with how a run ended. `about` is the account the device was connected to
 * when the run was asked for, and what it knew of its session then.
 * - No session: the session has ended (rule A8).
 * - The session is another account's: the server is asked who is signed in, and the device goes on as
 *   after a sign-in (rule Y3).
 * - The run went through, and the device had asked for the account to be deleted before it: the session holds,
 *   so the request never arrived (rule A19).
 * - Anything else, no answer among it, changes nothing (rules A8 and Y13).
 */
async function followed(ended: Ended, about: Connected | undefined) {
  if (ended === 'not-signed-in') await refused('no-session', about?.account)
  if (ended === 'wrong-account') await refused(await accountRoutes().session(), about?.account)
  if (ended === 'synced' && about?.session === 'asked') await carried(hearing({ account: { id: about.account, email: about.email } }, freshIds(), about.account))
}

/** The outcomes that were followed up. Whoever asked for the same run gets the same outcome, as one object, and it is followed up once. */
const followedUp = new WeakSet<Outcome>()

/** Whether what follows from a run is still to be done, by whoever asks this. If so, a delete that it dropped is told here (rule Y6). */
function toFollowUp(outcome: Outcome): boolean {
  if (followedUp.has(outcome)) return false
  followedUp.add(outcome)
  for (const key of outcome.kept) toast.info(keptNotice(nameAt(deviceStore().records(), key)))
  return true
}

/**
 * Asks for a sync run of the device and follows up how it ended. The app asks for every run this way, but for
 * the one before an account is deleted (`ranFirst`). It always resolves with how the run ended, once nothing of
 * it is left to do.
 */
export async function sync(): Promise<Outcome> {
  const about = deviceStore().connected()
  const outcome = await requestRun()
  if (toFollowUp(outcome)) await followed(outcome.ended, about)
  return outcome
}

/**
 * Asks for a code to be sent to an address (rule A1). Gives the step that follows, when it was sent. `deleting`
 * is the id of the account that the code is entered to delete, if it is entered for that (rule A16).
 *
 * The step names the address, so there is none when the device's account went from it while the answer was on
 * its way (rule A14). It is asked what it holds, as this tab may not have heard of that.
 */
export async function requestCode(email: string, deleting?: string): Promise<{ ok: true; step: CodeStep } | Extract<Asked, { ok: false }>> {
  const before = await rememberedNow()
  if (!before) return NOT_STORING
  const now = Date.now()
  const asked = await accountRoutes().askForCode(email)
  if (!asked.ok) return asked
  const after = await rememberedNow()
  const isAsItWas = after?.removals === before.removals && after.connected?.account === before.connected?.account
  return isAsItWas ? { ok: true, step: askedFor(email, now, deleting) } : NOT_STORING
}

/** The first sync run after signing in, and the notice of how many of the records `made` without an account it added to the account (rule A11). */
async function firstSync(made: RecordKey[]) {
  await sync()
  const added = addedNotice(addedTo(deviceStore().records(), made))
  if (added) toast.success(added)
}

/** How signing in on this device went: how entering the code did, or that the device could not take the account and is signed in to it nonetheless. */
export type SignedIn = Entered | { ok: false; why: 'not-signed-out' }

/** What signing in does goes one after the other: while a code is on its way, nobody asks what came of it. */
let signingIn: Promise<unknown> = Promise.resolve()
function inTurn<T>(does: () => Promise<T>): Promise<T> {
  const over = signingIn.then(does)
  signingIn = over.catch(() => {})
  return over
}

/** Ends the session of an account that the device does not take. Until that has worked the device remembers that there can be one. */
async function endedAgain(): Promise<boolean> {
  const { ok } = await accountRoutes().signOut()
  if (ok) forgetEntering()
  return ok
}

/**
 * The browser is signed in to `account`, and the device makes of that what `decision.ts` says: it is connected and
 * syncs for the first time, its session resumes, or the account waits for the user's answer (rules A2, A9 and A10).
 * `removals` is what the device counted when the user began to sign in.
 */
async function taken(account: Account, removals: number): Promise<SignedIn> {
  const heard = await carried(unlessRemovedSince(removals, hearing({ account }, freshIds())))
  if (heard === undefined || heard.did === 'refused') return { ok: false, why: (await endedAgain()) ? 'not-available' : 'not-signed-out' }
  forgetEntering()
  if (heard.did === 'connect') void firstSync(heard.made)
  if (heard.did === 'resume') void sync()
  return { ok: true, account }
}

/** Whether two addresses are one to the server, which writes them in small letters. */
const isSameAddress = (one: string, other: string) => one.toLowerCase() === other.toLowerCase()

/**
 * Finds out what came of a code that was entered and not answered: the server is asked who is signed in. If it is
 * `email`, the address whose code step the device is at, it goes on as if the code had been answered. If it is
 * anybody else, or no step is left, the user has gone on since: that session is ended, or it would be there without
 * the app showing it. Nothing comes back when nobody is signed in, and signing in starts from where it was.
 */
async function lookedFor(email: string | undefined, removals: number): Promise<SignedIn | undefined> {
  const said = await accountRoutes().session()
  if (typeof said === 'object' && email !== undefined && isSameAddress(said.account.email, email)) return taken(said.account, removals)
  const noneIsLeft = said === 'no-session' || (typeof said === 'object' && (await endedAgain()))
  if (!noneIsLeft) return { ok: false, why: 'no-answer' }
  forgetEntering()
}

/** Enters a code to sign in, and asks once who is signed in when no answer comes. */
async function codeEntered(email: string, code: string, removals: number): Promise<SignedIn> {
  // One that was entered before can have signed in already, and is good for nothing any more then.
  const found = isUnanswered() ? await lookedFor(email, removals) : undefined
  if (found) return found
  rememberEntering()
  const entered = await accountRoutes().enterCode(email, code)
  if (entered.ok) return taken(entered.account, removals)
  if (entered.why === 'no-answer') return (await lookedFor(email, removals)) ?? entered
  forgetEntering()
  return entered
}

/** Enters a code to confirm that the account is to be deleted (rule A16). The page shows its session before and after, so a missing answer hides none. */
async function codeConfirmed(email: string, code: string, removals: number): Promise<SignedIn> {
  const entered = await accountRoutes().enterCode(email, code)
  return entered.ok ? taken(entered.account, removals) : entered
}

/**
 * Enters the code that an address was sent. With the right one the browser is signed in, and the device goes on
 * with that account (`taken`). `deleting` is as with `requestCode`.
 *
 * A device that cannot take the account, because its store fails just then or holds what no step leaves, is
 * signed out again. So is one from which an account's data was removed while the code was on its way: the answer
 * would bring it back (rule A14). `not-available` says that signing in is not available on it, `not-signed-out`
 * that the new session could not be ended either.
 */
export const signIn = (email: string, code: string, deleting?: string): Promise<SignedIn> =>
  inTurn(async () => {
    const device = await rememberedNow()
    if (!device) return NOT_STORING
    return (deleting === undefined ? codeEntered : codeConfirmed)(email, code, device.removals)
  })

/** Whether the device knows of a session: its own account's, or that of one that waits. */
const knowsItsSession = (connected: Connected | undefined) => connected !== undefined && (typeof connected.session === 'object' || holds(connected.session))

/**
 * Goes on with a sign-in whose answer never came, when the app is opened or shown again (rule A2). On a device
 * where no code was left unanswered it asks the server for nothing.
 */
export const resumeSignIn = (): Promise<void> =>
  inTurn(async () => {
    if (!isUnanswered()) return
    const device = await rememberedNow()
    if (!device) return
    if (knowsItsSession(device.connected)) return forgetEntering()
    const came = await lookedFor(codeStepAt(Date.now(), 'signing-in')?.email, device.removals)
    if (came?.ok) forgetCodeStep()
  })

/**
 * How removing an account's data from the device went. When it did not, everything is still there. `more`: more
 * would have been lost than the user was told (rule A13). `not-removed`: it could not be stored (rule A14).
 */
export type RemovedHere = { ok: true } | { ok: false; why: 'more' | 'not-removed' }

/** Carries out a step that removes an account's data from the device, and says what it did. */
const removed = async (step: DeviceStep<Removal>): Promise<Removal | 'not-removed'> => (await carried(step)) ?? 'not-removed'

const cameOf = (did: Removal | 'not-removed'): RemovedHere => (did === 'more' || did === 'not-removed' ? { ok: false, why: did } : { ok: true })

/** Removes the account's data from the device without asking the server (rule P5). `told` is how many changes the user was told are lost with it. */
export const removeFromDevice = async (told: number): Promise<RemovedHere> => cameOf(await removed(removingData(told)))

/**
 * How signing out went. `not-stored`: the device can store nothing now, so nobody was signed out (rule A14).
 * `not-forgotten`: the account had been deleted, and the device could not store that. It learns it again with
 * its next sync run (rule A19).
 */
export type LeftHere = SignedOut | RemovedHere | { ok: false; why: 'not-stored' | 'not-forgotten' }

/**
 * Finds out what became of an account that the user has asked to be deleted, when the answer was lost and the
 * user signs out (rule A19). If the account is gone, the device holds the last copy of what was in it, and the
 * dialog had promised that it stays: it is not to be removed. The server would not say so by itself, as it
 * signs out a browser that has no session, too.
 *
 * Nothing comes back when signing out goes on: the device had not asked, or its session holds. Otherwise
 * signing out is over with this.
 */
async function foundOut(connected: Connected | undefined): Promise<LeftHere | undefined> {
  if (connected?.session !== 'asked') return undefined
  const said = await accountRoutes().session()
  const heard = await hear(said, connected.account)
  if (!heard) return { ok: false, why: said === 'no-session' ? 'not-forgotten' : 'not-available' }
  if (heard.did === 'miss' || heard.did === 'resume') return undefined
  return heard.did === 'nothing' ? { ok: false, why: 'no-answer' } : { ok: true }
}

async function signedOut(told: number): Promise<LeftHere> {
  // Read from the store and not from what this tab shows: another tab can have asked for the account to be deleted.
  const device = await rememberedNow()
  if (!device) return { ok: false, why: 'not-stored' }
  const found = await foundOut(device.connected)
  if (found) return found
  const answer = await accountRoutes().signOut()
  return answer.ok ? cameOf(await removed(signingOut(told))) : answer
}

/**
 * Signs out (rules A12 to A14): the server ends the session, and then the account's data is removed from
 * the device. A device that can store nothing asks the server for nothing. If the server does not say that it
 * ended the session, nothing is removed. `told` is how many changes the user was told are lost. If there are
 * more when the server has answered, nothing is removed either: the session has ended, which the account page
 * says. A device that can no longer store the removal by then finds the session ended with its first sync run
 * once the app is opened again (rule A8).
 *
 * A device that waits for the answer to a request to delete the account finds out first what became of it.
 */
export function signOut(told: number): Promise<LeftHere> {
  const over = signedOut(told)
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
  if (!(await rememberedNow())) return NOT_STORING
  const answer = await accountRoutes().signOut()
  if (answer.ok) await carried(declining)
  return answer
}

/**
 * How asking for the account to be deleted went, on this device. `ok`: the account is gone, and the device has
 * forgotten it. `not-fetched`: the device could not get first what the account holds, so nothing was asked of the
 * server (rule A15). `old-session`: a new code has to be entered first (rule A16). `not-forgotten`: the account is
 * gone, and the device could not store that. It learns it again with its next sync run (rule A19). `no-session`:
 * the session has ended, so the account was not deleted. With any other reason the device is as it was. Only with
 * `no-answer` it can be that it does not know what became of the account: then it remembers that it has asked.
 */
export type DeletedHere = { ok: true } | { ok: false; why: Unanswered | 'old-session' | 'not-forgotten' | 'no-session' | 'not-fetched' }

/**
 * What the answer to a request to delete the account says of it (rule A19). It makes a difference whether the
 * device had `asked` before and does not know what came of that. Only an earlier request can be why there is no
 * session. And a refusal is of this request alone: it says nothing of the earlier one, unless it is that the
 * sign-in is too old, for which there has to be a session.
 */
function saidBy(answer: Deleted, asked: 'asked' | 'asked-again'): Said {
  if (answer.ok) return 'deleted'
  const again = asked === 'asked-again'
  if (answer.why === 'no-session') return again ? 'no-session' : 'no-session-to-delete'
  if (answer.why === 'old-session') return 'not-deleted'
  return again || answer.why === 'no-answer' ? 'no-answer' : 'not-deleted'
}

/** The device does what the server's answer says of the account. `asked` is whether it had asked before that. */
async function answered(answer: Deleted, asked: 'asked' | 'asked-again', account: string): Promise<DeletedHere> {
  const said = saidBy(answer, asked)
  const heard = await hear(said, account)
  if (!answer.ok && said !== 'no-session') return { ok: false, why: answer.why }
  return heard ? { ok: true } : { ok: false, why: 'not-forgotten' }
}

/**
 * The sync run before the account is deleted, and how it ended. `about` is the account as with `followed`. What
 * follows from a run that was refused is not waited for: it waits itself until deleting the account is over
 * (`leaving`). When there was no session, `deleted` has said by then what that means, and nothing is left to learn.
 */
async function ranFirst(about: Connected): Promise<Ended> {
  const outcome = await requestRun()
  if (toFollowUp(outcome)) void followed(outcome.ended, about)
  return outcome.ended
}

/**
 * The run before the request found that there is no session. That is taken as the request's own answer would be,
 * which is not sent: a device that had asked before learns that the account is gone, and any other that its
 * session has ended (rule A19). A device on which another account waits has a session, which is that account's.
 */
async function withoutSession(account: string): Promise<DeletedHere> {
  const session = deviceStore().connected()?.session
  if (typeof session === 'object') return { ok: false, why: 'not-available' }
  return answered({ ok: false, why: 'no-session' }, session === 'asked' ? 'asked-again' : 'asked', account)
}

/** Asks the server to delete the account, once the device has everything that it holds. */
async function askedServer(account: string): Promise<DeletedHere> {
  const asking = await carried(askingToDelete(account))
  if (asking === undefined || asking === 'cannot') return { ok: false, why: 'not-available' }
  const answer = await accountRoutes().deleteAccount()
  // A run that the server answered before this request may have said meanwhile that it never arrived. What this
  // step answers says nothing: the device has asked by now in any case.
  await carried(askingToDelete(account))
  return answered(answer, asking, account)
}

async function deleted(account: string): Promise<DeletedHere> {
  const device = await rememberedNow()
  if (!device?.connected) return { ok: false, why: 'not-available' }
  // The user asks again: that an earlier request never arrived is not said of this one.
  await letBe()
  const ended = await ranFirst(device.connected)
  if (ended === 'synced') return askedServer(account)
  if (ended === 'not-signed-in' || ended === 'session-ended') return withoutSession(account)
  return { ok: false, why: ended === 'no-answer' ? 'no-answer' : 'not-fetched' }
}

/**
 * Deletes the account at the server, and makes the device forget it (rules A15 to A17).
 *
 * Everything the account holds is to stay on this device, also what another device has synced since. So a sync
 * run comes first, and unless it goes through nothing is asked of the server (rule A15). What another device
 * syncs between the two is not covered.
 *
 * The device remembers that it has asked before it asks, and does not ask when it cannot remember that. So a
 * lost answer is found out with the next word of the server's on the session (rule A19). No session is such a
 * word here, too, when an earlier answer was lost. Otherwise nothing was deleted, and the session has ended.
 */
export function deleteAccount(account: string): Promise<DeletedHere> {
  const over = deleted(account)
  leaving = over
  return over
}

/** The user has read that the account was not deleted, and does not ask again (rule A19). */
export const letBe = (): Promise<void> => carried(lettingBe)
