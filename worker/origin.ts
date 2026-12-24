import { createMiddleware } from 'hono/factory'
import type { ServedHosts } from './authOptions'
import { errorAnswer } from './errors'

/** The methods that change nothing. A browser lets any page send these anywhere. */
const READS = ['GET', 'HEAD', 'OPTIONS']

/**
 * Rule S5: refuses a request that may change data when the page that makes it is not one of the app's own. A
 * browser names that page in `Origin` on every such request, and sends the user's cookies along whoever made
 * it. A request without the header is not a browser's: a program made it, which has no user's cookies.
 *
 * Better Auth checks the origin of its own routes too, but only when the request carries cookies, and with
 * an answer of its own. This check comes first and is the same for every route.
 */
export function ownPagesOnly(hosts: ServedHosts) {
  return createMiddleware(async (c, next) => {
    const origin = c.req.header('origin')
    if (READS.includes(c.req.method) || origin === undefined || isOurs(origin, hosts)) return next()
    return errorAnswer('bad-origin')
  })
}

/**
 * Rule S5: answers a request under any host but the served ones as if there were nothing at all, before anything
 * else has looked at it.
 */
export function servedHostsOnly(hosts: ServedHosts) {
  return createMiddleware(async (c, next) => (isServed(new URL(c.req.raw.url).host, hosts) ? next() : errorAnswer('not-found')))
}

/** Whether a page at `origin` is the app's own: on one of the hosts it is served on, over their protocol. */
function isOurs(origin: string, hosts: ServedHosts): boolean {
  const page = URL.parse(origin)
  return page?.protocol === `${hosts.protocol}:` && isServed(page.host, hosts)
}

const isServed = (host: string, { allowedHosts }: ServedHosts): boolean => allowedHosts.some((pattern) => matches(host, pattern))

/** `*` in a pattern stands for any run of characters, as it does for Better Auth, which reads the same list. */
function matches(host: string, pattern: string): boolean {
  const literals = pattern.split('*').map((literal) => literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(`^${literals.join('.*')}$`).test(host)
}
