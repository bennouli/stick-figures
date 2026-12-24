import { BASE_ERROR_CODES, type BetterAuthOptions } from 'better-auth'
import { APIError, createAuthMiddleware, getIP } from 'better-auth/api'
import { emailOTP } from 'better-auth/plugins'
import * as z from 'zod'
// With their extensions: scripts/auth-schema.ts loads this file in Node, which wants them.
import { CODE_LIMITS } from './codeLimits.ts'
import { keyedHash } from './keyedHash.ts'

/**
 * What differs between the places these options are used: the Worker on Cloudflare, the dev server, a test,
 * and the script that writes the tables' migration. Everything else about sign-in is decided below, once.
 */
export interface AuthSetup {
  /** Signs the session cookie. */
  secret: string
  database: NonNullable<BetterAuthOptions['database']>
  hosts: ServedHosts
  /** Gets a sign-in code to its address. */
  sendSignInCode(mail: SignInCode): Promise<void>
  /**
   * Counts a code that an email address is about to be sent, or says no: the address, the network address that
   * asks for it or everybody together have had their share.
   */
  mayBeSentACode(asked: { email: string; networkAddress: string }): Promise<boolean>
  /** Deletes an account and everything the server holds of it, in one step. */
  deleteAccount(account: { id: string; email: string }): Promise<void>
  /** Keeps the Worker alive for work that goes on after the response has left. */
  inBackground(work: Promise<unknown>): void
}

/**
 * The hosts the server answers on, as patterns (`*` for any run of characters), and how they are reached. A
 * request to any other host is refused, and these are the only origins a browser may send a request from.
 */
export interface ServedHosts {
  allowedHosts: string[]
  protocol: 'http' | 'https'
}

export interface SignInCode {
  email: string
  code: string
}

const DAY = 24 * 60 * 60

/** How much of a browser's identification (its user agent) is kept with a session, in characters. The browsers' own are well below. */
const LONGEST_USER_AGENT = 512

/** Sign-in with a six-digit code sent by mail. An address that is new gets its account on first sign-in. */
export function authOptions(setup: AuthSetup) {
  return {
    secret: setup.secret,
    database: setup.database,
    // Not one fixed address: a developer's machine is opened on several. Better Auth takes each request's own
    // host if it is on the list, and trusts the list's hosts as origins. `protocol` is
    // spelled out because it also decides whether the session cookie is `Secure`: left to itself, Better
    // Auth asks NODE_ENV, which a Worker does not have.
    baseURL: setup.hosts,
    // Signed in for 90 days after the last use: a session used after a day or more is extended. Deleting the
    // account takes a sign-in from the last 24 hours (rule A16): `freshAge` counts from when the session
    // began, and using the session does not move that. It is Better Auth's default, spelled out.
    session: { expiresIn: 90 * DAY, updateAge: DAY, freshAge: DAY },
    user: {
      deleteUser: {
        enabled: true,
        // Better Auth deletes a user in three statements (its sessions, its sign-in rows, the user), which D1
        // does not let it make one step, and it knows nothing of the codes an address was sent. So the
        // account is deleted here, in one step, just before Better Auth's own delete. That then finds nothing
        // left to remove, and ends the browser's cookie.
        beforeDelete: (user) => setup.deleteAccount(user),
      },
    },
    // Better Auth keeps what the browser says of itself with the session, as long as it comes.
    databaseHooks: {
      session: { create: { before: async (session) => ({ data: { ...session, userAgent: session.userAgent?.slice(0, LONGEST_USER_AGENT) } }) } },
    },
    // On by hand, for the same NODE_ENV reason. In the database, because a Worker's memory is neither
    // shared between its instances nor kept.
    rateLimit: { enabled: true, storage: 'database' },
    // An error that is none of Better Auth's own answers is thrown on to the Worker, which answers and logs
    // every error in one place (rule S1). Left to itself Better Auth answers it with an empty 500.
    onAPIError: { throw: true },
    // Better Auth writes the errors it meets to the log as they are, and an error's words can repeat the
    // request's: an address, a code. So it writes nothing, and the Worker says what failed (worker/app.ts).
    logger: { disabled: true },
    hooks: {
      // What this server decides itself about a request for a code, before the plugin makes one. This is
      // where it has to be: after Better Auth's own limit per network address, and before a new code is
      // written, which replaces the one that was sent before and forgets that code's wrong guesses.
      // - A code is for signing in (rule A20). The routes of its other uses are not there
      //   (worker/accountRoutes.ts), but the one that sends codes would make one for them too and keep it
      //   under the address, for whoever asks. So a request that does not say `sign-in` is refused here.
      // - A code goes to an address. The plugin looks at that too, but only after this, when what was asked
      //   for has been counted in the database.
      // - The limits per email address and per day, which Better Auth does not have.
      before: createAuthMiddleware(async (ctx) => {
        const asked = codeAskedFor(ctx.path, ctx.body)
        if (asked === 'not-to-sign-in') throw notForSigningIn()
        if (asked === 'to-no-address') throw APIError.from('BAD_REQUEST', BASE_ERROR_CODES.INVALID_EMAIL)
        if (asked === undefined) return
        // The address as Better Auth's own limit counts it. A request that names none shares one count with the others.
        const networkAddress = getIP(ctx.headers ?? new Headers(), ctx.context.options) ?? 'none'
        if (!(await setup.mayBeSentACode({ email: asked.email, networkAddress }))) throw tooManyRequests()
      }),
    },
    advanced: {
      // Where Cloudflare puts the client's address; the limits above are counted per address. An IPv6 address counts
      // by its first 48 bits, because one connection can be given all that share them: by Better Auth's own
      // 64, one connection could count as thousands. An IPv4 address counts whole, also when it is written as an IPv6 one.
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'], ipv6Subnet: 48 },
      // Better Auth hands the sending of mail here, so the answer does not wait for it. How long a request
      // for a code takes would otherwise tell whether mail was sent.
      backgroundTasks: { handler: setup.inBackground },
      // Left to itself, Better Auth compares the tables with these options at the first request and keeps the
      // verdict for as long as the instance lives. An instance that started before the migrations were applied
      // would then answer 500 long after they are. Without the check a table that is missing fails the request
      // that needs it, and no other.
      database: { validateSchema: false },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: CODE_LIMITS.validMinutes * 60,
        allowedAttempts: CODE_LIMITS.wrongGuesses,
        // The database keeps a code's hash under the secret, not the code, so that reading the table is not
        // reading the codes. The count of wrong guesses stands behind the hash as before. A new request still
        // makes a new code (the plugin's `resendStrategy` stays "rotate"); sending the same one again would
        // need the code back.
        storeOTP: { hash: (code) => keyedHash(setup.secret, 'sign-in-code', code) },
        // Per network address. The plugin applies it to each of its paths on its own, so entering codes is
        // limited by the same numbers as asking for them.
        rateLimit: CODE_LIMITS.perNetworkAddress,
        // Signing in is the only use of a code here, so a code for anything else is never sent. No request
        // gets this far with one: the hook above refuses it and the plugin's other routes are not there.
        // Should either ever change, this still holds.
        sendVerificationOTP: async ({ email, otp, type }) => {
          if (type === 'sign-in') await setup.sendSignInCode({ email, code: otp })
        },
      }),
    ],
  } satisfies BetterAuthOptions
}

/**
 * An email address, as Better Auth's plugin takes a text for one: with the same function of the same package.
 * The plugin has no limit on the length. The longest address that mail can be sent to has 254 characters.
 */
const EMAIL_ADDRESS = z.email().max(254)

/**
 * What a request asks of the route that sends codes, read once, before Better Auth has looked at it:
 *
 * - a sign-in code for an address;
 * - `not-to-sign-in`: a code for another purpose, for none that it names, or nothing that can be read;
 * - `to-no-address`: a sign-in code for a text that is no address, or is too long to be one;
 * - undefined: nothing this server decides. The request is to another route, or it asks for a sign-in code
 *   and names no address as text, which Better Auth refuses as malformed.
 */
function codeAskedFor(path: string | undefined, body: { email?: unknown; type?: unknown } | undefined) {
  if (path !== '/email-otp/send-verification-otp') return undefined
  if (body?.type !== 'sign-in') return 'not-to-sign-in'
  if (typeof body.email !== 'string') return undefined
  return EMAIL_ADDRESS.safeParse(body.email).success ? { email: body.email } : 'to-no-address'
}

/**
 * The answer to a request for a code that is not for signing in. Worded as Better Auth words a request it
 * cannot read, so that the route has one answer for every malformed request: 400 and `VALIDATION_ERROR`.
 */
function notForSigningIn(): APIError {
  return new APIError('BAD_REQUEST', { code: 'VALIDATION_ERROR', message: '[body.type] Invalid option: expected "sign-in"' })
}

/** The answer Better Auth's own limit gives, so that a browser has one answer to read for every limit. */
function tooManyRequests(): APIError {
  return new APIError('TOO_MANY_REQUESTS', { message: 'Too many requests. Please try again later.' })
}
