/**
 * The step after asking for a sign-in code, as the device remembers it (rule P3): the address the code
 * went to, when, and how often it was entered wrong. It is there for as long as the code is valid, across
 * a reload and the app being closed and opened again: on an iPad, switching to Mail for the code can make
 * the installed app start again.
 *
 * It is kept in localStorage and not in the device store. It is no part of an account's data: a device
 * that is connected to no account can have asked for a code, and the store of such a device holds no
 * trace of an account.
 */

import type { SignedIn } from './account'

/** A code is void this long after it was sent (rule A3). The server counts the same: the stand-in server of the tests takes the number from here, and one suite holds it to the Worker. */
export const CODE_VALID_FOR = 5 * 60 * 1000

/** A code is void after this many wrong tries (rule A3). The server counts the same, as above. */
export const WRONG_TRIES = 3

const KEY = 'stick-figures.account.code-step'

export interface CodeStep {
  /** The address the code was sent to. */
  email: string
  /** When it was asked for, by the device's clock. */
  askedAt: number
  /** How often it was entered wrong. */
  wrong: number
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** What is stored, when it is a step as this app writes it. It is outside data, read here once. */
function parsed(stored: string | null): CodeStep | undefined {
  try {
    const value: unknown = JSON.parse(stored ?? 'null')
    if (!isObject(value)) return undefined
    const { email, askedAt, wrong } = value
    return typeof email === 'string' && email !== '' && isCount(askedAt) && isCount(wrong) ? { email, askedAt, wrong } : undefined
  } catch {
    return undefined
  }
}

/** The step the device remembers at `now`, while its code can still be valid. */
export function codeStepAt(now: number): CodeStep | undefined {
  const step = parsed(localStorage.getItem(KEY))
  return step && step.askedAt <= now && now - step.askedAt < CODE_VALID_FOR ? step : undefined
}

export const rememberCodeStep = (step: CodeStep) => localStorage.setItem(KEY, JSON.stringify(step))
export const forgetCodeStep = () => localStorage.removeItem(KEY)

/** The step after a code was sent to an address at `now`. */
export const askedFor = (email: string, now: number): CodeStep => ({ email, askedAt: now, wrong: 0 })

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
