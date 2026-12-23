import { betterAuth } from 'better-auth'
import { waitUntil } from 'cloudflare:workers'
import { authOptions } from './authOptions'
import { noteCodeRequest } from './codeRequests'
import { type CodeDelivery, sendSignInCode } from './mail'
import type { Surroundings } from './surroundings'

export type Auth = NonNullable<ReturnType<typeof createAuth>>

/**
 * How a sign-in code gets to its address (rule A5), or null where there is no way.
 *
 * On a developer's machine it is written to the terminal. A deployed Worker mails it. Without a mail binding
 * it has no way to get a code to anyone, and there is no sign-in: it must never fall back to the log, which on
 * Cloudflare is kept and can be read by more people than the mailbox's owner.
 */
function codeDelivery(where: Surroundings, mail: SendEmail | undefined): CodeDelivery | null {
  if (where.local) return { to: 'terminal' }
  return mail ? { to: 'mailbox', through: mail } : null
}

/**
 * Sign-in for the Worker, or null where it is not set up (rule S3): no secret, no database, or deployed with
 * no way to send mail. Then nobody can sign in, which is safer than what Better Auth would do with a missing
 * piece. It would sign cookies with a secret that is printed in its documentation, and keep users in memory.
 */
export function createAuth(env: Cloudflare.Env, where: Surroundings) {
  const { BETTER_AUTH_SECRET: secret, DB: database } = env
  const codes = codeDelivery(where, env.EMAIL)
  if (!secret || !database || !codes) return null
  return betterAuth(
    authOptions({
      secret,
      database,
      hosts: where.hosts,
      sendSignInCode: (mail) => sendSignInCode(codes, mail),
      mayBeSentACode: (email) => noteCodeRequest(database, email, Date.now()),
      inBackground: waitUntil,
    }),
  )
}
