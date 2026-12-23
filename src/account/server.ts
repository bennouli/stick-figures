/**
 * The server's account routes as the app asks them: a code for an address, the code entered, the session,
 * and signing out. They are Better Auth's own routes behind the Worker, asked with `fetch`. This is the
 * one place that reads their answers: what the server refuses is told here by the library's `code` or the
 * Worker's `error`, never by a message's wording, and "no answer" is told from "no session" (rule A8).
 *
 * Better Auth's own client for React is not used: it keeps nothing while the device is offline, and all
 * the app needs of it is these four requests.
 */

import type { Account } from '../store/device'
import { parseErrorAnswer } from '../sync/protocol'
import type { Said } from './decision'

/**
 * Why a request to an account route brought nothing to go on with.
 * - `no-answer`: nothing came back that the server wrote: no network, or something on the way answered in
 *   its place (rule P6).
 * - `not-available`: the server refused, for a reason that is neither the address's nor the code's:
 *   sign-in is not set up (rule C1), or it failed.
 * - `too-many`: over one of the limits of rule A4.
 */
export type Unanswered = 'no-answer' | 'not-available' | 'too-many'

/** How asking for a code went. `invalid-address`: the server does not take the address for one. */
export type Asked = { ok: true } | { ok: false; why: Unanswered | 'invalid-address' }

/**
 * How entering a code went. The right one gives the account the browser is signed in to from then on.
 * `wrong-code`: it is not the code (rule A3). `void-code`: it has run out, or was guessed wrong too often.
 */
export type Entered = { ok: true; account: Account } | { ok: false; why: Unanswered | 'wrong-code' | 'void-code' }

/** How signing out went. */
export type SignedOut = { ok: true } | { ok: false; why: Unanswered }

/** The account routes. Each resolves whatever happens: a request that fails says why. */
export interface AccountRoutes {
  /** Asks the server to send a sign-in code to an address. */
  askForCode(email: string): Promise<Asked>
  /** Enters the code that the address was sent. */
  enterCode(email: string, code: string): Promise<Entered>
  /** Ends the session of this browser at the server. */
  signOut(): Promise<SignedOut>
  /** Asks the server who is signed in on this browser. */
  session(): Promise<Said>
}

/** Where the Worker answers the account routes. */
const ROUTES = {
  askForCode: '/api/auth/email-otp/send-verification-otp',
  enterCode: '/api/auth/sign-in/email-otp',
  signOut: '/api/auth/sign-out',
  session: '/api/auth/get-session',
}

/** The codes of the library's refusals that the page has words for, for each route that can get them. */
const ASKING = { INVALID_EMAIL: 'invalid-address' } as const
const ENTERING = { INVALID_OTP: 'wrong-code', TOO_MANY_ATTEMPTS: 'void-code', OTP_EXPIRED: 'void-code' } as const
/** Signing out and the session route get no refusal of the library's that the page has words for. */
const NONE: Readonly<Record<string, never>> = {}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string' && value !== ''

/**
 * Why the server refused, read from the status and the body of its answer. `codes` are the library's codes
 * that mean something to the route that was asked.
 *
 * The library's refusals are `{ code, message }`, the Worker's own are `{ error }` with the status that
 * belongs to the code, and over a limit the answer is a 429 that names neither. Anything else was not
 * written by the server.
 */
function refusal<Why extends string>(status: number, body: unknown, codes: Readonly<Record<string, Why>>): Unanswered | Why {
  if (!isObject(body)) return 'no-answer'
  if (typeof body.code === 'string') return Object.hasOwn(codes, body.code) ? codes[body.code] : 'not-available'
  if (parseErrorAnswer(body, status).ok) return 'not-available'
  return status === 429 ? 'too-many' : 'no-answer'
}

/** What a request came back with: the body of an answer that is no refusal, or why there is none. */
type Came<Why> = { ok: true; body: unknown } | { ok: false; why: Unanswered | Why }

/** Whether an answer says that the server did what it was asked: the library's `{ success: true }`. */
const done = (body: unknown) => isObject(body) && body.success === true

/** The account that an answer names as the one that is signed in, when it names one. */
function accountIn(body: unknown): Account | undefined {
  const user = isObject(body) ? body.user : undefined
  return isObject(user) && isText(user.id) && isText(user.email) ? { id: user.id, email: user.email } : undefined
}

/**
 * The server's account routes over the network. The session travels in the browser's cookie, which a
 * request to the app's own origin carries by itself.
 */
export function accountOverTheNetwork(ask: typeof fetch = (...request) => fetch(...request)): AccountRoutes {
  /** One request, read once, here, where its answer enters the app. */
  async function came<Why extends string>(path: string, request: RequestInit | undefined, codes: Readonly<Record<string, Why>>): Promise<Came<Why>> {
    try {
      const response = await ask(path, request)
      const body: unknown = await response.json()
      return response.ok ? { ok: true, body } : { ok: false, why: refusal(response.status, body, codes) }
    } catch {
      // No network, or a body that is no JSON.
      return { ok: false, why: 'no-answer' }
    }
  }
  const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

  return {
    async askForCode(email) {
      // A code is for signing in and for nothing else: the server refuses a request that does not say so (rule A20).
      const answer = await came(ROUTES.askForCode, post({ email, type: 'sign-in' }), ASKING)
      if (!answer.ok) return answer
      return done(answer.body) ? { ok: true } : { ok: false, why: 'no-answer' }
    },
    async enterCode(email, code) {
      const answer = await came(ROUTES.enterCode, post({ email, otp: code }), ENTERING)
      if (!answer.ok) return answer
      const account = accountIn(answer.body)
      return account ? { ok: true, account } : { ok: false, why: 'no-answer' }
    },
    async signOut() {
      const answer = await came(ROUTES.signOut, post({}), NONE)
      if (!answer.ok) return answer
      return done(answer.body) ? { ok: true } : { ok: false, why: 'no-answer' }
    },
    async session() {
      const answer = await came(ROUTES.session, undefined, NONE)
      if (!answer.ok) return 'no-answer'
      if (answer.body === null) return 'no-session'
      const account = accountIn(answer.body)
      return account ? { account } : 'no-answer'
    },
  }
}

const app = accountOverTheNetwork()

/** The account routes of the server the app is served from. */
export const accountRoutes = (): AccountRoutes => app
