/**
 * The step after asking for a code, as the device remembers it (rules P3 and A16): the address the code went
 * to, when, and how often it was entered wrong, and whether it is entered to sign in or to go on deleting
 * the account. It is there for as long as the code is valid, across a reload and the app being closed and
 * opened again: on an iPad, switching to Mail for the code can make the installed app start again. After that
 * the device does not keep it: the address in it may be one that was only typed in. The privacy policy says
 * what it holds and how long it stays (`src/components/Legal.tsx`).
 *
 * It is kept in localStorage and not in the device store. It is no part of an account's data: a device
 * that is connected to no account can have asked for a code, and the store of such a device holds no
 * trace of an account.
 */

import { fieldsOf } from '../store/record'
import type { SignedIn } from './account'

/** A code is void this long after it was sent (rule A3). The server counts the same: the stand-in server of the tests takes the number from here, and one suite holds it to the Worker. */
export const CODE_VALID_FOR = 5 * 60 * 1000

/** A code is void after this many wrong tries (rule A3). The server counts the same, as above. */
export const WRONG_TRIES = 3

const KEY = 'stick-figures.account.code-step'

/** What a code is entered for: to sign in (rule P3), or to confirm that the account is to be deleted (rule A16). */
export type Purpose = 'signing-in' | 'deleting'

/** What a code confirms that is entered to delete an account. */
export interface Deleting {
  /** The id of the account. */
  account: string
  /** How many swaps the user was told are discarded with it (rule A15). */
  told: number
}

export interface CodeStep {
  /** The address the code was sent to. */
  email: string
  /** When it was asked for, by the device's clock. */
  askedAt: number
  /** How often it was entered wrong. */
  wrong: number
  /** The code is entered for deleting this account. Left out: it is entered for signing in. */
  deleting?: Deleting
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isText = (value: unknown): value is string => typeof value === 'string' && value !== ''

/** What a stored step says of the account it is to delete. null: something that this app does not write. */
function deletingAt(stored: unknown): Deleting | undefined | null {
  if (stored === undefined) return undefined
  const { account, told } = fieldsOf(stored)
  return isText(account) && isCount(told) ? { account, told } : null
}

/** What is stored, when it is a step as this app writes it. It is outside data, read here once. */
function parsed(stored: string | null): CodeStep | undefined {
  try {
    const { email, askedAt, wrong, ...more } = fieldsOf(JSON.parse(stored ?? 'null'))
    const deleting = deletingAt(more.deleting)
    if (deleting === null || !isText(email) || !isCount(askedAt) || !isCount(wrong)) return undefined
    return { email, askedAt, wrong, ...(deleting && { deleting }) }
  } catch {
    return undefined
  }
}

const purposeOf = ({ deleting }: CodeStep): Purpose => (deleting ? 'deleting' : 'signing-in')

/** Whether the code of a step can be valid at `now`. One that was asked for later than that cannot: the device's clock was set back. */
const canBeValid = ({ askedAt }: CodeStep, now: number) => askedAt <= now && now - askedAt < CODE_VALID_FOR

export const rememberCodeStep = (step: CodeStep) => localStorage.setItem(KEY, JSON.stringify(step))
export const forgetCodeStep = () => localStorage.removeItem(KEY)

/** The step the device remembers at `now`, whatever its code is for. What is stored and is none, or none any more, is removed. */
function stepAt(now: number): CodeStep | undefined {
  const step = parsed(localStorage.getItem(KEY))
  if (step && canBeValid(step, now)) return step
  forgetCodeStep()
  return undefined
}

/** The step the device remembers at `now` for that purpose, while its code can still be valid. */
export function codeStepAt(now: number, purpose: Purpose = 'signing-in'): CodeStep | undefined {
  const step = stepAt(now)
  return step && purposeOf(step) === purpose ? step : undefined
}

/**
 * Removes the step whose code has expired at `now`. The app does that at every start, on every device: whoever
 * asked for a code and never came back to the account page would leave the address there otherwise.
 */
export const forgetExpiredCodeStep = (now: number) => void stepAt(now)

/** The step after a code was sent to an address at `now`: for signing in, or for `deleting` an account. */
export const askedFor = (email: string, now: number, deleting?: Deleting): CodeStep => ({ email, askedAt: now, wrong: 0, ...(deleting && { deleting }) })

/** The step after its code was entered wrong once more. */
export const enteredWrong = (step: CodeStep): CodeStep => ({ ...step, wrong: step.wrong + 1 })

/**
 * Whether the code was entered wrong so often that it is void (rule A3). The server says so only at the
 * try after: its answer to the third wrong try is that of any wrong code. So the device counts, too.
 */
export const isVoid = (step: CodeStep) => step.wrong >= WRONG_TRIES

/** What is left of the step once its code was entered and `entered` came back. Nothing: the code signed in. */
export function afterEntering(step: CodeStep, entered: SignedIn): CodeStep | undefined {
  if (entered.ok) return undefined
  if (entered.why === 'wrong-code') return enteredWrong(step)
  // The server can count more wrong tries than this device: a code can be entered on any device.
  return entered.why === 'void-code' ? { ...step, wrong: WRONG_TRIES } : step
}
