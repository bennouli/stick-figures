/**
 * The sentences the user reads on the account page, in its dialogs and in its notices (rule P9 and the table
 * of notices), as the spec writes them. What a button, a field or a heading is called stands where it is drawn.
 *
 * The spec gives each counted text for one number. For 1 the same sentence is said of one thing.
 */

import { CODE_LIMITS } from '../../worker/codeLimits'
import type { RejectReason } from '../sync/protocol'
import type { LeftHere, RemovedHere, SignedIn } from './account'
import type { Asked, Unanswered } from './server'

/** `3 changes`, `1 change`. */
const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`

/** One wording for one thing, another for more. */
const oneOrMore = (count: number, one: string, more: string) => (count === 1 ? one : more)

/** A name as the texts quote it. */
const quoted = (name: string) => `‘${name}’`

/** Why a request to the server brought nothing, in the page's words. */
export type Why = Exclude<Asked | SignedIn, { ok: true }>['why']

/**
 * What the page says when a request brought nothing to go on with. A missing answer never blames the
 * address or the code (rule P6).
 */
export const WHY: Record<Why, string> = {
  'wrong-code': 'That code is not right. Check it and try again.',
  'void-code': 'That code is no longer valid. Ask for a new one.',
  'too-many': 'Too many attempts. Try again later.',
  'no-answer': 'This needs a network connection.',
  'not-available': 'Signing in is not available at the moment.',
  // The table has no text for an address the server does not take for one.
  'invalid-address': 'That is not an email address. Check it and try again.',
  // Nor for a device that could not take the account it had just signed in to.
  'not-signed-out': 'Signing in is not available at the moment, and this browser could not be signed out again.',
}

/** What an account is for (rule P2). */
export const WHAT_FOR = 'An account keeps your exercises and routines in sync between your devices. It is free and optional.'

/** What the page says, in place of all it offers, in a tab that is outdated (rule D8). */
export const RELOAD_FOR_ACCOUNT = 'A newer version of Stick Figures is open in another tab. Reload to use your account here.'

/** Where the code went, on the step after asking for one (rule P3). `again`: another one had been sent before. */
export const codeSentTo = (address: string, again: boolean) => `We sent a ${again ? 'new' : 'six-digit'} code to ${address}. It is valid for ${CODE_LIMITS.validMinutes} minutes.`

export const SIGN_OUT_NEEDS_NETWORK = 'Signing out needs a network connection.'
/** Why an account's data is still on the device. */
export type NotRemoved = Extract<RemovedHere, { ok: false }>['why']
/** What the page says when the account's data was not removed (rules A14 and P5). Nothing, when more would have been lost than the user was told: that is asked again. */
export const notRemoved = (why: NotRemoved) => (why === 'more' ? undefined : 'Your exercises and routines could not be removed from this device. Open the app again and remove them here.')
/**
 * What the page says when an answer to the question about another account came to nothing (rule A10). It says
 * nothing of signing out: the user was signing in.
 */
export const notAnswered = (why: Unanswered | NotRemoved) => (why === 'more' || why === 'not-removed' ? notRemoved(why) : WHY[why])
/** Why signing out did not do all it was to do. */
export type NotSignedOut = Extract<LeftHere, { ok: false }>['why']
/**
 * What the page says when signing out did not do all it was to do: the server did not end the session (rule
 * A12), the account's data could not be removed, which the device found out before the server was asked or
 * after it (rule A14), or the account turned out to be deleted and the device could not store that (rule A19).
 */
export const notSignedOut = (why: NotSignedOut) => {
  if (why === 'more') return undefined
  if (why === 'not-forgotten') return NOT_FORGOTTEN
  if (why === 'not-stored') return 'You were not signed out: your exercises and routines could not be removed from this device. Open the app again and sign out then.'
  if (why === 'not-removed') return 'You are signed out, but your exercises and routines could not be removed from this device. Open the app again and remove them here.'
  return why === 'no-answer' ? SIGN_OUT_NEEDS_NETWORK : WHY[why]
}
/** What the page says when the account was not deleted (rule A19). */
export const NOT_DELETED = 'Your account was not deleted. Try again.'
/** What the page says, beside that the session has ended, when that is why the account was not deleted (rule A19). */
export const NOT_DELETED_SESSION_ENDED = 'Your account was not deleted: your session has ended. Sign in again, then delete it.'
/** The table has no text for an account that is deleted while the device cannot store that. */
export const NOT_FORGOTTEN = 'Your account was deleted, but this device could not store that. Open the app again.'
/** What the page says when asking for the account to be deleted did not end with that (rules A15 and A16). */
export const notDeleted = (why: Why) => (why === 'not-available' ? NOT_DELETED : WHY[why])
export const SESSION_ENDED = 'Your session has ended. Everything on this device is still here.'
export const SESSION_ENDED_NOTICE = 'Your session has ended. Sign in again to keep syncing.'
export const ALL_SYNCED = 'All synced'

/** The status line for changes that have not reached the account (rule Y14). */
export const notSentYet = (count: number) => `${counted(count, 'change')} not sent yet`

/** The status line for swaps (rule Y14). */
export const swapsLine = (count: number) => `${count} ${oneOrMore(count, 'has', 'have')} a version on this device that was never sent`

/** What the account page says of a change the server refused, by the reason (rule Y8). */
export const REJECTED: Record<RejectReason, (name: string) => string> = {
  'too-large': (name) => `${quoted(name)} is too large to sync.`,
  'account-full': (name) => `Your account is full. Delete something to sync ${quoted(name)}.`,
  invalid: (name) => `${quoted(name)} could not be synced.`,
}

/** `3 changes on this device were never sent to your account.` */
const neverSentFromHere = (count: number) => `${counted(count, 'change')} on this device ${oneOrMore(count, 'was', 'were')} never sent to your account.`

/** `they are lost.` */
const areLost = (count: number) => `${oneOrMore(count, 'it is', 'they are')} lost.`

/** The warning before signing out with changes that were never sent (rule A13). */
export const signOutWarning = (count: number) => `${neverSentFromHere(count)} If you sign out now, ${areLost(count)}`

/** The warning before removing an account's data from the device with changes that were never sent (rule P5). */
export const removeWarning = (count: number) => `${neverSentFromHere(count)} If you remove ${oneOrMore(count, 'it', 'them')} now, ${areLost(count)}`

/** A question as its paragraphs: what it is about, and, when there are any, what is lost of so many things. */
const asking = (about: string, count: number, lost: (were: string) => string) => (count > 0 ? [about, lost(oneOrMore(count, 'was', 'were'))] : [about])

/**
 * The question before another account takes the device over (rule A10): whose data the device holds and who
 * signs in, and how many changes were never sent.
 */
export const otherAccountQuestion = (earlier: string, signingIn: string, neverSent: number) =>
  asking(`This device still holds the exercises and routines of ${earlier}. Signing in as ${signingIn} removes them from this device.`, neverSent, (were) => `${counted(neverSent, 'change')} ${were} never sent and will be lost.`)

const DELETES = 'This deletes your account and the exercises, routines and settings stored for it on the server. They stay on this device. This cannot be undone.'
/** What the dialog says that deleting the account does (rule A15), and how many swaps are discarded with it. */
export const deletingAccount = (swaps: number) => asking(DELETES, swaps, (were) => `${counted(swaps, 'version')} that ${were} never sent will be discarded.`)

/** What the code before deleting the account is for, and where it went (rule A16). `again`: another one had been sent before. */
export const confirmWithCode = (address: string, again: boolean) => `To delete your account, confirm that it is you. We sent a ${again ? 'new code' : 'code'} to ${address}.`

/** The notice of what the first sync run after signing in added to the account (rule A11). Nothing: it added nothing, and nothing is said. */
export function addedNotice({ exercises, routines }: { exercises: number; routines: number }): string | undefined {
  const added = [exercises > 0 && counted(exercises, 'exercise'), routines > 0 && counted(routines, 'routine')].filter((part) => part !== false)
  return added.length > 0 ? `${added.join(' and ')} added to your account` : undefined
}

/** The notice that the account was deleted, as the user had asked (rule A17). */
export const ACCOUNT_DELETED_NOTICE = 'Your account was deleted. Your exercises and routines are still on this device.'

/** The notice that a delete was dropped because the account had a newer edit (rule Y6). */
export const keptNotice = (name: string) => `${quoted(name)} was changed on another device, so it was not deleted`
