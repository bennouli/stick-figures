/**
 * The texts the user reads on the account page, in its dialogs and in its notices (rule P9 and the table
 * of notices). They are here and nowhere else, as the spec writes them.
 *
 * The spec gives each counted text for one number. For 1 the same sentence is said of one thing.
 */

import type { RejectReason } from '../sync/protocol'
import type { SignedIn } from './account'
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

/** Where the code went, on the step after asking for one (rule P3). `again`: another one had been sent before. */
export const codeSentTo = (address: string, again: boolean) => `We sent a ${again ? 'new' : 'six-digit'} code to ${address}. It is valid for 5 minutes.`

export const SIGN_OUT_NEEDS_NETWORK = 'Signing out needs a network connection.'
/** What the page says when the server did not end a session it was asked to end (rules A12 and A10). */
export const notSignedOut = (why: Unanswered) => (why === 'no-answer' ? SIGN_OUT_NEEDS_NETWORK : WHY[why])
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

/**
 * The question before another account takes the device over (rule A10), as its paragraphs: whose data
 * the device holds and who signs in, and, when there are any, how many changes were never sent.
 */
export const otherAccountQuestion = (earlier: string, signingIn: string, neverSent: number): string[] => [
  `This device still holds the exercises and routines of ${earlier}. Signing in as ${signingIn} removes them from this device.`,
  ...(neverSent > 0 ? [`${counted(neverSent, 'change')} ${oneOrMore(neverSent, 'was', 'were')} never sent and will be lost.`] : []),
]

/** The notice of what the first sync run after signing in added to the account (rule A11). Nothing: it added nothing, and nothing is said. */
export function addedNotice({ exercises, routines }: { exercises: number; routines: number }): string | undefined {
  const added = [exercises > 0 && counted(exercises, 'exercise'), routines > 0 && counted(routines, 'routine')].filter((part) => part !== false)
  return added.length > 0 ? `${added.join(' and ')} added to your account` : undefined
}

/** The notice that a delete was dropped because the account had a newer edit (rule Y6). */
export const keptNotice = (name: string) => `${quoted(name)} was changed on another device, so it was not deleted`
