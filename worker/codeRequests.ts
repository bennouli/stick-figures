import { CODE_LIMITS } from './codeLimits'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

/** A request for a sign-in code: the address it is to go to, and which network address asks, as a hash (worker/keyedHash.ts). */
export interface CodeRequest {
  email: string
  network: string
}

/**
 * Notes that an email address is about to be sent a sign-in code at `now`, and says yes. Says no, and notes
 * nothing, when that would be more codes than rule A4 allows: for the address in the last hour or the last day,
 * for the network address that asks in the last day, or for all addresses together in the last day.
 *
 * Counting and noting are one statement, so of two requests that arrive together only one can get the last
 * place. The address is compared as Better Auth compares it: lower-cased.
 */
export async function noteCodeRequest(database: D1Database, { email: address, network }: CodeRequest, now: number): Promise<boolean> {
  const email = address.toLowerCase()
  const { perEmailAddress, codesADay } = CODE_LIMITS
  const [noted] = await database.batch([
    database
      .prepare(
        `INSERT INTO codeRequest (email, sentAt, network)
         SELECT ?1, ?2, ?3
         WHERE (SELECT count(*) FROM codeRequest WHERE email = ?1 AND sentAt > ?2 - ?4) < ?6
           AND (SELECT count(*) FROM codeRequest WHERE email = ?1 AND sentAt > ?2 - ?5) < ?7
           AND (SELECT count(*) FROM codeRequest WHERE network = ?3 AND sentAt > ?2 - ?5) < ?8
           AND (SELECT count(*) FROM codeRequest WHERE sentAt > ?2 - ?5) < ?9`,
      )
      .bind(email, now, network, HOUR, DAY, perEmailAddress.anHour, perEmailAddress.aDay, codesADay.perNetworkAddress, codesADay.overall),
    // What no limit looks at any more. Rows of an address that never asks again are left to the daily cleanup.
    database.prepare('DELETE FROM codeRequest WHERE email = ?1 AND sentAt <= ?2 - ?3').bind(email, now, DAY),
  ])
  return noted.meta.changes === 1
}

/**
 * The statement that forgets every code an email address was sent (rule S16). For when the address's account
 * is deleted: the table knows addresses, not accounts, so its rows do not go with the user's row by
 * themselves. A statement and not the deed, so that it is one step with the deleting (worker/deleteAccount.ts).
 *
 * The address is taken out of the rows. That a code was sent, when, and for which network address stays until the
 * cleanup: the limits that are not the address's own go on counting it. It belongs to no account.
 */
export function forgettingCodeRequests(database: D1Database, address: string): D1PreparedStatement {
  return database.prepare("UPDATE codeRequest SET email = '' WHERE email = ?1").bind(address.toLowerCase())
}
