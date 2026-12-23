import type { BetterAuthOptions } from 'better-auth'
import { emailOTP } from 'better-auth/plugins'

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

/** Sign-in with a six-digit code sent by mail. An address that is new gets its account on first sign-in. */
export function authOptions(setup: AuthSetup) {
  return {
    secret: setup.secret,
    database: setup.database,
    // Not one fixed address: production, workers.dev and every preview have their own. Better Auth takes
    // each request's own host if it is on the list, and trusts the list's hosts as origins. `protocol` is
    // spelled out because it also decides whether the session cookie is `Secure`: left to itself, Better
    // Auth asks NODE_ENV, which a Worker does not have.
    baseURL: setup.hosts,
    // Signed in for 90 days after the last use: a session used after a day or more is extended.
    session: { expiresIn: 90 * DAY, updateAge: DAY },
    // On by hand, for the same NODE_ENV reason. In the database, because a Worker's memory is neither
    // shared between its instances nor kept.
    rateLimit: { enabled: true, storage: 'database' },
    advanced: {
      // Where Cloudflare puts the client's address; the limits above are counted per address.
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
      // Better Auth hands the sending of mail here, so the answer does not wait for it. How long a request
      // for a code takes would otherwise tell whether mail was sent.
      backgroundTasks: { handler: setup.inBackground },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        // The plugin also hands out codes to verify an address or to reset a password, to whoever asks.
        // Signing in is the only use of a code here, so a code for anything else is never sent.
        sendVerificationOTP: async ({ email, otp, type }) => {
          if (type === 'sign-in') await setup.sendSignInCode({ email, code: otp })
        },
      }),
    ],
  } satisfies BetterAuthOptions
}
