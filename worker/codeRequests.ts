import { CODE_LIMITS } from './codeLimits'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

/**
 * Notes that an email address is about to be sent a sign-in code at `now`, and says yes. Says no, and notes
 * nothing, when the address has had as many codes as rule A4 allows in the last hour or the last day.
 *
 * Counting and noting are one statement, so of two requests that arrive together only one can get the last
 * place. The address is compared as Better Auth compares it: lower-cased.
 */
export async function noteCodeRequest(database: D1Database, address: string, now: number): Promise<boolean> {
  const email = address.toLowerCase()
  const { anHour, aDay } = CODE_LIMITS.perEmailAddress
  const [noted] = await database.batch([
    database
      .prepare(
        `INSERT INTO codeRequest (email, sentAt)
         SELECT ?1, ?2
         WHERE (SELECT count(*) FROM codeRequest WHERE email = ?1 AND sentAt > ?2 - ?3) < ?4
           AND (SELECT count(*) FROM codeRequest WHERE email = ?1 AND sentAt > ?2 - ?5) < ?6`,
      )
      .bind(email, now, HOUR, anHour, DAY, aDay),
    // What no limit looks at any more. Rows of an address that never asks again are left to the daily cleanup.
    database.prepare('DELETE FROM codeRequest WHERE email = ?1 AND sentAt <= ?2 - ?3').bind(email, now, DAY),
  ])
  return noted.meta.changes === 1
}

/**
 * The statement that forgets every code an email address was sent (rule S16). For when the address's account
 * is deleted: the table knows addresses, not accounts, so its rows do not go with the user's row by
 * themselves. A statement and not the deed, so that it is one step with the deleting (worker/deleteAccount.ts).
 */
export function forgettingCodeRequests(database: D1Database, address: string): D1PreparedStatement {
  return database.prepare('DELETE FROM codeRequest WHERE email = ?1').bind(address.toLowerCase())
}
