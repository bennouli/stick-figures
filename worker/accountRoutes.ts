import { createMiddleware } from 'hono/factory'
import { errorAnswer } from './errors'

/** Where a browser signs out. */
export const SIGN_OUT = '/api/auth/sign-out'

/**
 * The account routes there are: those of Better Auth's that the app uses. This list alone decides it. The
 * library has many more, which are not there, and two kinds of them must not be:
 *
 * - Other uses of a code (rule A20). A code that is never mailed can still be guessed, and the limit per email
 *   address covers signing in alone. The worst of them sets a password for the account of whoever's address is
 *   given.
 * - The route that a mailed link to delete an account would open (rule A16): an account is deleted by a sign-in
 *   from the last 24 hours and by nothing else. No such link is ever mailed here, and the route is a GET, which
 *   the check of the page's origin lets through (rule S5).
 */
const ROUTES = [
  'POST /api/auth/email-otp/send-verification-otp',
  'POST /api/auth/sign-in/email-otp',
  `POST ${SIGN_OUT}`,
  'GET /api/auth/get-session',
  'POST /api/auth/delete-user',
]

/**
 * Lets a request through to Better Auth only if it is to one of these routes. Any other is answered as one to
 * any unknown path is (rule S1), and Better Auth does not see it: it would count the request before it looks
 * for the route, in a row for every path that anybody makes up.
 *
 * The path is compared as it was sent, letter by letter. To Hono's router `%73ign-out` is `sign-out`. Better
 * Auth would count it as one more path.
 */
export const accountRoutesOnly = createMiddleware(async (c, next) => {
  const { method, url } = c.req.raw
  return ROUTES.includes(`${method} ${new URL(url).pathname}`) ? next() : errorAnswer('not-found')
})

/**
 * The largest body a request to an account route may have, in bytes: 4 KB. The largest the app sends is an
 * address and a code, or an address and what the code is for. That is at most some 300 bytes, and under 2 KB
 * if every character of the address is written as an escape.
 *
 * Better Auth has no limit of its own: it reads whatever comes, and the sign-in tables keep what they are given.
 */
export const MAX_ACCOUNT_REQUEST_BYTES = 4 * 1024
