import { forgettingCodeRequests } from './codeRequests'

/** An account as deleting needs it named: by the id of its user, and by the address it signs in with. */
export interface AccountToDelete {
  id: string
  email: string
}

/**
 * Deletes an account and everything the server holds of it (rule S16):
 *
 * - its user, and with that row every row that belongs to it: its sessions and sign-in rows, its counter, its
 *   records and its applied mutations. The tables say so themselves (`on delete cascade` in migrations/).
 * - the record of the codes its address was sent, which no table ties to the user.
 *
 * One batch, so all of it or none: an account is never left signed out with its records still stored, which
 * a device that asked for the delete would take for deleted (rule A19). Asked again, it finds nothing left to
 * delete, and that is no failure.
 */
export async function deleteAccount(database: D1Database, { id, email }: AccountToDelete): Promise<void> {
  await database.batch([forgettingCodeRequests(database, email), database.prepare('DELETE FROM "user" WHERE "id" = ?1').bind(id)])
}
