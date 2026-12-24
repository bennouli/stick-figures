/**
 * The step after asking for a code, as the device remembers it (rules P3 and A16): the address the code went
 * to, when, and how often it was entered wrong, and whether it is entered to sign in or to go on deleting
 * the account. It is there for as long as the code is valid, across a reload and the app being closed and
 * opened again: on an iPad, switching to Mail for the code can make the installed app start again. After that
 * the device does not keep it: the address in it may be one that was only typed in. Nor does it once the account
 * that it is connected to goes from it (`useAccountOnDevice.ts`). The privacy policy says
 * what it holds and how long it stays (`src/components/Legal.tsx`).
 *
 * It is kept in localStorage and not in the device store. It is no part of an account's data: a device
 * that is connected to no account can have asked for a code, and the store of such a device holds no
 * trace of an account.
 */

import { CODE_LIMITS } from '../../worker/codeLimits'
import { fieldsOf, isCount, isNonEmptyText } from '../sync/protocol'
import type { SignedIn } from './account'

/** A code is void this long after it was sent, in ms (rule A3). It is the server's number. */
export const CODE_VALID_FOR = CODE_LIMITS.validMinutes * 60 * 1000

/** A code is void after this many wrong tries (rule A3). It is the server's number, too. */
export const WRONG_TRIES = CODE_LIMITS.wrongGuesses

const KEY = 'stick-figures.account.code-step'

/** Where the device keeps that a code was entered to sign in and that nobody knows yet what came of it. It is `true` or not there, and names nobody. */
const ENTERING = 'stick-figures.account.entering'

/** What a code is entered for: to sign in (rule P3), or to confirm that the account is to be deleted (rule A16). */
export type Purpose = 'signing-in' | 'deleting'

export interface CodeStep {
  /** The address the code was sent to. */
  email: string
  /** When it was asked for, by the device's clock. */
  askedAt: number
  /** How often it was entered wrong. */
  wrong: number
  /** The id of the account that the code is entered to delete. Left out: it is entered for signing in. */
  deleting?: string
}

/** What is stored, when it is a step as this app writes it. It is outside data, read here once. */
function parsed(stored: string | null): CodeStep | undefined {
  try {
    const { email, askedAt, wrong, deleting } = fieldsOf(JSON.parse(stored ?? 'null'))
    if (!isNonEmptyText(email) || !isCount(askedAt) || !isCount(wrong)) return undefined
    if (deleting === undefined) return { email, askedAt, wrong }
    return isNonEmptyText(deleting) ? { email, askedAt, wrong, deleting } : undefined
  } catch {
    return undefined
  }
}

const purposeOf = ({ deleting }: CodeStep): Purpose => (deleting ? 'deleting' : 'signing-in')

/** Whether the code of a step can be valid at `now`. One that was asked for later than that cannot: the device's clock was set back. */
const canBeValid = ({ askedAt }: CodeStep, now: number) => askedAt <= now && now - askedAt < CODE_VALID_FOR

export const rememberCodeStep = (step: CodeStep) => localStorage.setItem(KEY, JSON.stringify(step))
export const forgetCodeStep = () => localStorage.removeItem(KEY)

/** Remembers what became of a step once its code was entered, unless the device has forgotten the step since, or remembers a later one (rule A14). */
export function updateCodeStep(step: CodeStep) {
  if (parsed(localStorage.getItem(KEY))?.askedAt === step.askedAt) rememberCodeStep(step)
}

/** The step the device remembers at `now`, whatever its code is for. What is stored and is none, or none any more, is removed. */
function stepAt(now: number): CodeStep | undefined {
  const step = parsed(localStorage.getItem(KEY))
  if (step && canBeValid(step, now)) return step
  forgetCodeStep()
  return undefined
}

/** The step the device remembers at `now` for that purpose, while its code can still be valid. */
export function codeStepAt(now: number, purpose: Purpose): CodeStep | undefined {
  const step = stepAt(now)
  return step && purposeOf(step) === purpose ? step : undefined
}

/**
 * Removes the step whose code has expired at `now`. The app does that at every start, on every device: whoever
 * asked for a code and never came back to the account page would leave the address there otherwise.
 */
export const forgetExpiredCodeStep = (now: number) => void stepAt(now)

/** The step after a code was sent to an address at `now`: for signing in, or for `deleting` the account with that id. */
export const askedFor = (email: string, now: number, deleting?: string): CodeStep => ({ email, askedAt: now, wrong: 0, ...(deleting && { deleting }) })

/** The step after its code was entered wrong once more. */
export const enteredWrong = (step: CodeStep): CodeStep => ({ ...step, wrong: step.wrong + 1 })

/**
 * Whether the code was entered wrong so often that it is void (rule A3). The server says so only at the
 * try after: its answer to the third wrong try is that of any wrong code. So the device counts, too.
 */
export const isVoid = (step: CodeStep) => step.wrong >= WRONG_TRIES

/**
 * Whether a code was entered to sign in and its answer never came, in this tab or in one that is closed by now.
 * The server may have signed the browser in. The device keeps that also when the step, which names the address, is
 * over: until it has asked who is signed in (`account.ts`).
 */
export const isUnanswered = () => localStorage.getItem(ENTERING) !== null
export const rememberEntering = () => localStorage.setItem(ENTERING, 'true')
export const forgetEntering = () => localStorage.removeItem(ENTERING)

/** What is left of the step once its code was entered and `entered` came back. Nothing: the code signed in. */
export function afterEntering(step: CodeStep, entered: SignedIn): CodeStep | undefined {
  if (entered.ok) return undefined
  if (entered.why === 'wrong-code') return enteredWrong(step)
  // The server can count more wrong tries than this device: a code can be entered on any device.
  return entered.why === 'void-code' ? { ...step, wrong: WRONG_TRIES } : step
}
