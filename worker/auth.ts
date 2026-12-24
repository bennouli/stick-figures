import { betterAuth } from 'better-auth'
import { waitUntil } from 'cloudflare:workers'
import { authOptions } from './authOptions'
import { noteCodeRequest } from './codeRequests'
import { deleteAccount } from './deleteAccount'
import { keyedHash } from './keyedHash'
import { type CodeDelivery, sendSignInCode } from './mail'
import type { Surroundings } from './surroundings'

/** Accounts where they are set up: sign-in, and the database that holds the users and what they sync. */
export type Accounts = NonNullable<ReturnType<typeof createAccounts>>

/**
 * How a sign-in code gets to its address (rule A5), or null where there is no way.
 *
 * On a developer's machine it is written to the terminal. A deployed Worker mails it. Without a mail binding
 * it has no way to get a code to anyone, and there is no sign-in: it must never fall back to the log, which can
 * be read by others than the mailbox's owner.
 */
function codeDelivery(where: Surroundings, mail: SendEmail | undefined): CodeDelivery | null {
  if (where.local) return { to: 'terminal' }
  return mail ? { to: 'mailbox', through: mail } : null
}

/**
 * Accounts for the Worker, or null where they are not set up (rule S3): no secret, no database, or deployed
 * with no way to send mail. Then nobody can sign in, which is safer than what Better Auth would do with a
 * missing piece. It would sign cookies with a secret that is printed in its documentation, and keep users in
 * memory.
 */
export function createAccounts(env: Cloudflare.Env, where: Surroundings) {
  const { BETTER_AUTH_SECRET: secret, DB: database } = env
  const codes = codeDelivery(where, env.EMAIL)
  if (!secret || !database || !codes) return null
  const auth = betterAuth(
    authOptions({
      secret,
      database,
      hosts: where.hosts,
      sendSignInCode: (mail) => sendSignInCode(codes, mail),
      mayBeSentACode: async ({ email, networkAddress }) => noteCodeRequest(database, { email, network: await keyedHash(secret, 'network-address', networkAddress) }, Date.now()),
      deleteAccount: (account) => deleteAccount(database, account),
      inBackground: waitUntil,
    }),
  )
  return { auth, database }
}
