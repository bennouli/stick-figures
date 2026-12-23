import { parsePullAnswer, type PullAnswer } from '../src/sync/protocol'

/** A content as the table keeps it: its JSON, which nothing here looks into (rule S17). No text: deleted. */
const contentOf = (doc: unknown): unknown => (typeof doc === 'string' ? JSON.parse(doc) : null)

/**
 * What a pull is answered with (rule S14): every record of the account with a version above `since`, the
 * names of all that are not deleted, and the account's counter.
 *
 * The three are read in one batch, which D1 runs as one transaction: a push that lands meanwhile is wholly in
 * the answer or wholly after its cursor. What the tables gave is read with the parser the app reads the
 * answer with, so the Worker sends nothing the app would refuse.
 */
export async function pull(database: D1Database, user: string, since: number): Promise<PullAnswer> {
  const [changed, live, counter] = await database.batch<Record<string, unknown>>([
    database
      .prepare('SELECT kind, id, version, doc, saved_at AS savedAt FROM record WHERE user_id = ?1 AND version > ?2 ORDER BY version, kind, id')
      .bind(user, since),
    database.prepare('SELECT kind, id FROM record WHERE user_id = ?1 AND deleted_at IS NULL ORDER BY kind, id').bind(user),
    database.prepare('SELECT coalesce((SELECT seq FROM account_sync WHERE user_id = ?1), 0) AS cursor').bind(user),
  ])
  const answer = parsePullAnswer({
    cursor: counter.results[0]?.cursor,
    changed: changed.results.map((record) => ({ ...record, doc: contentOf(record.doc) })),
    live: live.results.map(({ kind, id }) => [kind, id]),
  })
  if (!answer.ok) throw new Error('The tables hold what no pull can be answered with')
  return answer.value
}
