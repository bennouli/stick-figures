import { betterAuth } from 'better-auth'
import { waitUntil } from 'cloudflare:workers'
import { authOptions, type ServedHosts } from './authOptions'
import { sendSignInCode } from './mail'

export type Auth = NonNullable<ReturnType<typeof createAuth>>

/** Where the deployed Worker is reached: the domain, its workers.dev address, and each pull request's preview. */
const DEPLOYED: ServedHosts = {
  allowedHosts: [
    'www.stickfigures.online',
    'stick-figures.bennouli-cloudflare.workers.dev',
    '*-stick-figures.bennouli-cloudflare.workers.dev',
  ],
  protocol: 'https',
}

/** On Cloudflare the hosts above. The dev server names its own, and is reached without TLS. */
function servedHosts(env: Cloudflare.Env): ServedHosts {
  if (!env.AUTH_LOCAL_HOSTS) return DEPLOYED
  return { allowedHosts: env.AUTH_LOCAL_HOSTS.split(',').map((host) => host.trim()), protocol: 'http' }
}

/**
 * Sign-in for the Worker, or null where accounts are not set up: no secret, or no database. Then nobody can
 * sign in, which is safer than what Better Auth would do with a missing piece. It would sign cookies with a
 * secret that is printed in its documentation, and keep users in memory.
 */
export function createAuth(env: Cloudflare.Env) {
  if (!env.BETTER_AUTH_SECRET || !env.DB) return null
  return betterAuth(
    authOptions({
      secret: env.BETTER_AUTH_SECRET,
      database: env.DB,
      hosts: servedHosts(env),
      sendSignInCode: (mail) => sendSignInCode(env, mail),
      inBackground: waitUntil,
    }),
  )
}
