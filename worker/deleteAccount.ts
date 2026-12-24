import { forgettingCodeRequests } from './codeRequests'

/** An account as deleting needs it named: by the id of its user, and by the address it signs in with. */
export interface AccountToDelete {
  id: string
  email: string
}

/**
 * What Better Auth's code plugin makes a code for. Only a sign-in code is ever made here (rule A20): a
 * request for another is refused before the plugin runs (worker/authOptions.ts). The other two are named
 * all the same, so that a code for one goes with the account too, should anything ever let the plugin make it.
 */
const CODE_PURPOSES = ['sign-in', 'email-verification', 'forget-password'] as const

/**
 * The statement that removes the codes of an email address that nobody has entered. Better Auth keeps a code
 * in its table `verification`, under a name made of the code's purpose and the address, lower-cased
 * (`toOTPIdentifier` in its email-otp plugin). The name is asked for in full: an address may hold `_` and `%`,
 * and may end like another address, so no pattern is safe.
 */
function forgettingUnusedCodes(database: D1Database, address: string): D1PreparedStatement {
  const names = CODE_PURPOSES.map((purpose) => `${purpose}-otp-${address.toLowerCase()}`)
  return database.prepare('DELETE FROM verification WHERE identifier IN (?1, ?2, ?3)').bind(...names)
}

/**
 * Deletes an account and everything the server holds of it (rule S16):
 *
 * - its user, and with that row every row that belongs to it: its sessions and sign-in rows, its counter, its
 *   records and its applied mutations. The tables say so themselves (`on delete cascade` in migrations/).
 * - what no table ties to the user, because it is kept by address: the record of the codes the address was
 *   sent, and its codes that nobody has entered.
 *
 * What is counted per network address stays: it belongs to no account. That is Better Auth's `rateLimit`, and that
 * a code was sent, without the address it went to.
 *
 * One batch, so all of it or none: an account is never left signed out with its records still stored, which
 * a device that asked for the delete would take for deleted (rule A19). Asked again, it finds nothing left to
 * delete, and that is no failure.
 */
export async function deleteAccount(database: D1Database, { id, email }: AccountToDelete): Promise<void> {
  await database.batch([
    forgettingCodeRequests(database, email),
    forgettingUnusedCodes(database, email),
    database.prepare('DELETE FROM "user" WHERE "id" = ?1').bind(id),
  ])
}
