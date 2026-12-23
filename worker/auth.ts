import { betterAuth } from 'better-auth'
import { waitUntil } from 'cloudflare:workers'
import { authOptions, type ServedHosts } from './authOptions'
import { noteCodeRequest } from './codeRequests'
import { type CodeDelivery, sendSignInCode } from './mail'

export type Auth = NonNullable<ReturnType<typeof createAuth>>

/** What about sign-in depends on where the Worker runs. */
interface Surroundings {
  hosts: ServedHosts
  codes: CodeDelivery
}

/** Where the deployed Worker is reached: the domain, its workers.dev address, and each pull request's preview. */
const DEPLOYED_HOSTS: ServedHosts = {
  allowedHosts: [
    'www.stickfigures.online',
    'stick-figures.bennouli-cloudflare.workers.dev',
    '*-stick-figures.bennouli-cloudflare.workers.dev',
  ],
  protocol: 'https',
}

/**
 * Deployed, or on a developer's machine: the one place that is decided. A Worker is local when
 * AUTH_LOCAL_HOSTS is set, which only .dev.vars does.
 *
 * - Deployed, it answers on the hosts above over https and mails its codes. Without a mail binding it has no
 *   way to get a code to anyone, and there is no sign-in (null): it must never fall back to the log, which
 *   on Cloudflare is kept and can be read by more people than the mailbox's owner.
 * - Local, it answers on the hosts the variable names, over plain http, and writes its codes to the terminal.
 *
 * The variable is the only thing that tells the two apart, so it must never be set at Cloudflare. Set there
 * to the hosts of a developer's machine, as in .dev.vars.example, it does no harm to the log: the deployed
 * host is then not on the list, and no request for a code is answered. Set there to the deployed host
 * itself, the Worker would write codes to its log for any request that is not from an https page.
 */
function surroundings(env: Cloudflare.Env): Surroundings | null {
  if (env.AUTH_LOCAL_HOSTS) {
    const allowedHosts = env.AUTH_LOCAL_HOSTS.split(',').map((host) => host.trim())
    return { hosts: { allowedHosts, protocol: 'http' }, codes: { to: 'terminal' } }
  }
  if (!env.EMAIL) return null
  return { hosts: DEPLOYED_HOSTS, codes: { to: 'mailbox', through: env.EMAIL } }
}

/**
 * Sign-in for the Worker, or null where it is not set up (rule S3): no secret, no database, or deployed with
 * no way to send mail. Then nobody can sign in, which is safer than what Better Auth would do with a missing
 * piece. It would sign cookies with a secret that is printed in its documentation, and keep users in memory.
 */
export function createAuth(env: Cloudflare.Env) {
  const { BETTER_AUTH_SECRET: secret, DB: database } = env
  const where = surroundings(env)
  if (!secret || !database || !where) return null
  return betterAuth(
    authOptions({
      secret,
      database,
      hosts: where.hosts,
      sendSignInCode: (mail) => sendSignInCode(where.codes, mail),
      mayBeSentACode: (email) => noteCodeRequest(database, email, Date.now()),
      inBackground: waitUntil,
    }),
  )
}
