import { CODE_LIMITS } from '../../worker/codeLimits'
import { CODE_VALID_FOR, WRONG_TRIES } from '../account/codeStep'
import { fieldsOf } from '../sync/protocol'
import type { Answer } from './signIn.contract'

// Sign-in on the stand-in server: asking for a code, entering it, the session, signing out and deleting the
// account, in memory. It is a model of the rules A1 to A4, A6, A16, A20 and S16 as the Worker answers them
// with Better Auth in it, and it passes the contract suite that the Worker passes (`signIn.contract.ts`).
// The limits on codes are the Worker's own numbers (`worker/codeLimits.ts`).

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** One network address may ask this often, and enter a code this often, until ten minutes have passed without a request that was allowed (rule A4). */
const PER_NETWORK_ADDRESS = { max: CODE_LIMITS.perNetworkAddress.max, window: CODE_LIMITS.perNetworkAddress.window * 1000 }
/** An address has at most this many characters: no mail can be sent to a longer one (rule A20). */
const LONGEST_ADDRESS = 254
/** Deleting the account needs a session that began less than this long ago (rule A16). */
const FRESH_FOR = DAY

/** An account as sign-in knows it. */
export interface User {
  id: string
  email: string
}

/** The code that an address was last sent, and how often it was guessed wrong. */
interface Code {
  code: string
  sentAt: number
  wrong: number
}

/** Whose a session is, and when it began. */
interface Session {
  user: User
  began: number
}

/** A code that was sent: to which address, until its account is deleted, for which network address, and when. */
interface Sent {
  email: string | null
  networkAddress: number
  at: number
}

/** How often a network address has made one kind of request, and when it was last allowed to. */
interface Counted {
  count: number
  last: number
}

const refusal = (status: number, code: string): Answer => ({ status, body: { code, message: code } })
const INVALID_EMAIL = refusal(400, 'INVALID_EMAIL')
const MALFORMED = refusal(400, 'VALIDATION_ERROR')
const WRONG_CODE = refusal(400, 'INVALID_OTP')
const EXPIRED_CODE = refusal(400, 'OTP_EXPIRED')
const VOID_CODE = refusal(403, 'TOO_MANY_ATTEMPTS')
const NO_SESSION = refusal(401, 'UNAUTHORIZED')
const OLD_SESSION = refusal(400, 'SESSION_EXPIRED')
/** The answer over a limit names no code. */
const TOO_MANY: Answer = { status: 429, body: { message: 'Too many requests. Please try again later.' } }
const DONE: Answer = { status: 200, body: { success: true } }
const DELETED: Answer = { status: 200, body: { success: true, message: 'User deleted' } }

const isEmail = (text: string) => text.length <= LONGEST_ADDRESS && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)

/** Every code that was sent, and whether there may be one more (rule A4). */
function sentCodes(now: () => number) {
  const sent: Sent[] = []
  /** How many codes were sent for one email address, or for one network address, or, without either, overall, in the time up to now. */
  const count = (within: number, of: Partial<Sent> = {}) =>
    sent.filter((one) => one.at > now() - within && [one.email, undefined].includes(of.email) && [one.networkAddress, undefined].includes(of.networkAddress)).length

  return {
    /** Notes that an email address is sent a code, or says that it, the network address that asks, or all addresses together have had their share. */
    mayBeSent(email: string, networkAddress: number): boolean {
      const { perEmailAddress, codesADay } = CODE_LIMITS
      const full = [
        count(HOUR, { email }) >= perEmailAddress.anHour,
        count(DAY, { email }) >= perEmailAddress.aDay,
        count(DAY, { networkAddress }) >= codesADay.perNetworkAddress,
        count(DAY) >= codesADay.overall,
      ]
      if (full.includes(true)) return false
      sent.push({ email, networkAddress, at: now() })
      return true
    },
    /** Takes an email address out, and leaves that its codes were sent (rule S16). */
    forget(email: string) {
      for (const one of sent) if (one.email === email) one.email = null
    },
  }
}

/**
 * Sign-in in memory. `now` is the server's clock, `newUser` makes the account of an address that signs in
 * for the first time, and `removeUser` removes what the rest of the server holds of an account.
 */
export function standInSignIn(now: () => number, newUser: (email: string) => User, removeUser: (user: User) => void) {
  /** By address in lower case: upper and lower case make no difference (rule A4). */
  const users = new Map<string, User>()
  const codes = new Map<string, Code>()
  const sent = sentCodes(now)
  /** By network address and kind of request. */
  const counted = new Map<string, Counted>()
  /** By token. */
  const sessions = new Map<string, Session>()
  let tokens = 0
  let made = 0

  /** Rule A4, per network address: counts a request of one kind, or says that it is one too many. A request that is refused is not counted. */
  function allowed(networkAddress: number, kind: string): boolean {
    const key = `${networkAddress} ${kind}`
    const before = counted.get(key)
    const count = before && now() - before.last < PER_NETWORK_ADDRESS.window ? before.count : 0
    if (count >= PER_NETWORK_ADDRESS.max) return false
    counted.set(key, { count: count + 1, last: now() })
    return true
  }

  /** A code of six digits that differs from the last one, so that a test can tell a new code from the one before. */
  const newCode = () => String(100_000 + ((made++ * 7919) % 900_000))

  /** The account of an address, made when the address signs in for the first time (rule A2). */
  function userOf(email: string): User {
    const user = users.get(email) ?? newUser(email)
    users.set(email, user)
    return user
  }

  /** Begins a session of an account, and gives its token. */
  function begun(user: User): string {
    const token = `session-${++tokens}`
    sessions.set(token, { user, began: now() })
    return token
  }

  /** The session of a token. None: there is no such session, or no longer. */
  const sessionOf = (token: string | undefined) => (token === undefined ? undefined : sessions.get(token))

  /** Ends every session of an account. */
  function endSessionsOf(account: string) {
    for (const [token, { user }] of sessions) if (user.id === account) sessions.delete(token)
  }

  /** What a code is answered with when it is entered as `entered`. */
  function verdictOn(code: Code, entered: string): Answer | 'right' {
    if (now() - code.sentAt > CODE_VALID_FOR) return EXPIRED_CODE
    if (code.wrong >= WRONG_TRIES) return VOID_CODE
    return entered === code.code ? 'right' : WRONG_CODE
  }

  /**
   * What an address is answered with when it enters a code. A wrong try is counted. Any other answer uses
   * the code up: the right one, and that it has run out or was guessed wrong too often.
   */
  function judged(email: string, entered: string): Answer | 'right' {
    const code = codes.get(email)
    if (!code) return WRONG_CODE
    const verdict = verdictOn(code, entered)
    if (verdict === WRONG_CODE) code.wrong += 1
    else codes.delete(email)
    return verdict
  }

  return {
    /** `POST /api/auth/email-otp/send-verification-otp` from a network address. */
    askForCode(networkAddress: number, body: unknown): Answer {
      if (!allowed(networkAddress, 'ask')) return TOO_MANY
      const { email, type } = fieldsOf(body)
      if (type !== 'sign-in' || typeof email !== 'string') return MALFORMED
      // Before a code is noted: what is no address is sent none, so it has no share that could be used up.
      if (!isEmail(email)) return INVALID_EMAIL
      if (!sent.mayBeSent(email.toLowerCase(), networkAddress)) return TOO_MANY
      codes.set(email.toLowerCase(), { code: newCode(), sentAt: now(), wrong: 0 })
      return DONE
    },
    /**
     * `POST /api/auth/sign-in/email-otp` from a network address. With the right code it also gives the
     * token of the session it began, which the browser keeps as its cookie.
     */
    enterCode(networkAddress: number, body: unknown): Answer & { session?: string } {
      if (!allowed(networkAddress, 'enter')) return TOO_MANY
      const { email, otp } = fieldsOf(body)
      if (typeof email !== 'string' || typeof otp !== 'string') return MALFORMED
      const answer = judged(email.toLowerCase(), otp)
      if (answer !== 'right') return answer
      const user = userOf(email.toLowerCase())
      const session = begun(user)
      return { status: 200, body: { token: session, user }, session }
    },
    /** `POST /api/auth/sign-out`: ends the session of that token, if there is one. */
    signOut(session: string | undefined): Answer {
      if (session !== undefined) sessions.delete(session)
      return DONE
    },
    /**
     * `POST /api/auth/delete-user`: deletes the account of that token's session, with its sessions and all
     * that is kept of its address (rule S16). The body is looked at first, and then the session.
     */
    deleteAccount(token: string | undefined, body: unknown): Answer {
      if (body === undefined) return MALFORMED
      const session = sessionOf(token)
      if (!session) return NO_SESSION
      if (now() - session.began >= FRESH_FOR) return OLD_SESSION
      const { user } = session
      endSessionsOf(user.id)
      for (const kept of [users, codes]) kept.delete(user.email)
      sent.forget(user.email)
      removeUser(user)
      return DELETED
    },
    /** `GET /api/auth/get-session`: whose session a token is, as the route says it, or null. */
    session: (session: string | undefined): Answer => {
      const user = sessionOf(session)?.user
      return { status: 200, body: user ? { session: { token: session, userId: user.id }, user } : null }
    },
    /** Whose session a token is. Nobody's: there is no such session, or no longer. */
    signedIn: (session: string | undefined): User | undefined => sessionOf(session)?.user,
    /** The code that an address was last sent and that is still to be entered. */
    codeFor: (email: string): string | undefined => codes.get(email.toLowerCase())?.code,
    /** Begins a session for the account of an address without a code, and gives its token: for a device that a test starts signed in. */
    begin: (email: string): string => begun(userOf(email.toLowerCase())),
    /** Ends every session of an account, as when they have run out or the account was deleted elsewhere (rule A8). */
    endSessionsOf,
  }
}
