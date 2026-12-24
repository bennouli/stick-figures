/**
 * The server's account routes as the app asks them: a code for an address, the code entered, the session,
 * signing out, and deleting the account. They are Better Auth's own routes behind the Worker, asked with `fetch`. This is the
 * one place that reads their answers: what the server refuses is told here by the library's `code` or the
 * Worker's `error`, never by a message's wording, and "no answer" is told from "no session" (rule A8).
 *
 * Better Auth's own client for React is not used: it keeps nothing while the device is offline, and all
 * the app needs of it is these five requests.
 */

import type { Account } from '../store/device'
import { fieldsOf, isNonEmptyText, parseErrorAnswer } from '../sync/protocol'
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

/**
 * How asking for the account to be deleted went. `ok`: the account is gone, with everything the server held of
 * it (rule S16). `no-answer`: the server may have deleted it or not, and does not say, which is so after a
 * failure inside it, too (rule A19). `old-session`: the sign-in is too long ago (rule A16). `no-session`:
 * nobody is signed in on this browser, as when the account is gone already. With any other reason the
 * server has deleted nothing.
 */
export type Deleted = { ok: true } | { ok: false; why: Unanswered | 'old-session' | 'no-session' }

/** The account routes. Each resolves whatever happens: a request that fails says why. */
export interface AccountRoutes {
  /** Asks the server to send a sign-in code to an address. */
  askForCode(email: string): Promise<Asked>
  /** Enters the code that the address was sent. */
  enterCode(email: string, code: string): Promise<Entered>
  /** Ends the session of this browser at the server. */
  signOut(): Promise<SignedOut>
  /** Asks the server to delete the account that is signed in on this browser. */
  deleteAccount(): Promise<Deleted>
  /** Asks the server who is signed in on this browser. */
  session(): Promise<Said>
}

/** Where the Worker answers the account routes. */
const ROUTES = {
  askForCode: '/api/auth/email-otp/send-verification-otp',
  enterCode: '/api/auth/sign-in/email-otp',
  signOut: '/api/auth/sign-out',
  deleteAccount: '/api/auth/delete-user',
  session: '/api/auth/get-session',
}

/** The codes of the refusals that mean something of their own to a route, for each route that can get them. */
const ASKING = { INVALID_EMAIL: 'invalid-address' } as const
const ENTERING = { INVALID_OTP: 'wrong-code', TOO_MANY_ATTEMPTS: 'void-code', OTP_EXPIRED: 'void-code' } as const
const DELETING = { SESSION_EXPIRED: 'old-session', UNAUTHORIZED: 'no-session', 'server-error': 'no-answer' } as const
/** Signing out and the session route get no refusal that means something of its own to them. */
const NONE: Readonly<Record<string, never>> = {}

/** The code that the server names for its refusal: the library's, or the Worker's own with the status that belongs to it. */
function codeIn(status: number, body: unknown): string | undefined {
  const { code } = fieldsOf(body)
  if (typeof code === 'string') return code
  const own = parseErrorAnswer(body, status)
  return own.ok ? own.value : undefined
}

/**
 * Why the server refused, read from the status and the body of its answer. `codes` are the codes that mean
 * something of their own to the route that was asked.
 *
 * The library's refusals are `{ code, message }`, the Worker's own are `{ error }` with the status that
 * belongs to the code, and over a limit the answer is a 429, whatever it names. Anything else was not
 * written by the server.
 */
function refusal<Why extends string>(status: number, body: unknown, codes: Readonly<Record<string, Why>>): Unanswered | Why {
  const code = codeIn(status, body)
  if (code !== undefined && Object.hasOwn(codes, code)) return codes[code]
  if (status === 429) return 'too-many'
  return code === undefined ? 'no-answer' : 'not-available'
}

/** What a request came back with: the body of an answer that is no refusal, or why there is none. */
type Came<Why = never> = { ok: true; body: unknown } | { ok: false; why: Unanswered | Why }

/** Nothing came back that the server wrote: no answer at all, or one that something on the way gave in its place (rule P6). */
const NO_ANSWER = { ok: false, why: 'no-answer' } as const

/** Whether the server did what it was asked, which it says with the library's `{ success: true }`. */
function doneBy<Why>(came: Came<Why>): { ok: true } | { ok: false; why: Unanswered | Why } {
  if (!came.ok) return came
  return fieldsOf(came.body).success === true ? { ok: true } : NO_ANSWER
}

/** The account that an answer names as the one that is signed in, when it names one. */
function accountIn(body: unknown): Account | undefined {
  const { id, email } = fieldsOf(fieldsOf(body).user)
  return isNonEmptyText(id) && isNonEmptyText(email) ? { id, email } : undefined
}

/** The account that entering a code signed the browser in to. */
function signedInBy<Why>(came: Came<Why>): { ok: true; account: Account } | { ok: false; why: Unanswered | Why } {
  if (!came.ok) return came
  const account = accountIn(came.body)
  return account ? { ok: true, account } : NO_ANSWER
}

/** What the session route says. Only its plain `null` means that there is no session: anything it cannot say is no answer (rule A8). */
function saidBy(came: Came): Said {
  if (!came.ok) return 'no-answer'
  if (came.body === null) return 'no-session'
  const account = accountIn(came.body)
  return account ? { account } : 'no-answer'
}

/**
 * The server's account routes over the network. The session travels in the browser's cookie, which a
 * request to the app's own origin carries by itself.
 */
export function accountOverTheNetwork(ask: typeof fetch = (...request) => fetch(...request)): AccountRoutes {
  /** One request, read once, here, where its answer enters the app. */
  async function came<Why extends string>(path: string, request: RequestInit, codes: Readonly<Record<string, Why>>): Promise<Came<Why>> {
    try {
      const response = await ask(path, request)
      const body: unknown = await response.json()
      return response.ok ? { ok: true, body } : { ok: false, why: refusal(response.status, body, codes) }
    } catch {
      // No network, or a body that is no JSON.
      return NO_ANSWER
    }
  }
  const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

  return {
    // A code is for signing in and for nothing else: the server refuses a request that does not say so (rule A20).
    askForCode: async (email) => doneBy(await came(ROUTES.askForCode, post({ email, type: 'sign-in' }), ASKING)),
    enterCode: async (email, code) => signedInBy(await came(ROUTES.enterCode, post({ email, otp: code }), ENTERING)),
    signOut: async () => doneBy(await came(ROUTES.signOut, post({}), NONE)),
    // Better Auth refuses the request without a body, so an empty one is sent.
    deleteAccount: async () => doneBy(await came(ROUTES.deleteAccount, post({}), DELETING)),
    // The answer names the account, so the browser keeps no copy of it (rule A14).
    session: async () => saidBy(await came(ROUTES.session, { cache: 'no-store' }, NONE)),
  }
}

const app = accountOverTheNetwork()

/** The account routes of the server the app is served from. */
export const accountRoutes = (): AccountRoutes => app
