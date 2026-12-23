import { type Mutation, type Parsed, parsePullAnswer, parsePushAnswers, type PullAnswer, type PushAnswers } from '../src/sync/protocol'

/** A content as the table keeps it: its JSON, which nothing here looks into (rule S17). No text: deleted. */
const contentOf = (doc: unknown): unknown => (typeof doc === 'string' ? JSON.parse(doc) : null)

/** Raises the account's counter by one. The first push of an account starts it, at 1. */
const RAISE = 'INSERT INTO account_sync (user_id, seq) VALUES (?1, 1) ON CONFLICT (user_id) DO UPDATE SET seq = seq + 1'

/** The account's counter as the push that runs this has raised it: the version of everything it writes. */
const VERSION = '(SELECT seq FROM account_sync WHERE user_id = ?1)'

/** Notes that a mutation is applied by this push, at this push's version. */
const LOG = `
  INSERT INTO applied_mutation (user_id, mutation_id, kind, id, version, applied_at)
  SELECT ?1, ?2, ?3, ?4, ${VERSION}, ?5`

/**
 * Writes the record of a mutation that this push has noted as applied, and of no other: the note has to
 * carry the mutation's id, its record and this push's version.
 */
const WRITE = `
  INSERT INTO record (user_id, kind, id, version, doc, saved_at, deleted_at)
  SELECT user_id, kind, id, version, ?5, ?6, ?7 FROM applied_mutation
  WHERE user_id = ?1 AND mutation_id = ?2 AND kind = ?3 AND id = ?4 AND version = ${VERSION}
  ON CONFLICT (user_id, kind, id) DO UPDATE
  SET version = excluded.version, doc = excluded.doc, saved_at = excluded.saved_at, deleted_at = excluded.deleted_at`

/** Reads what a mutation is to be answered with, after it was applied or not. */
const READ = `
  SELECT 'ok' AS verdict, version AS applied FROM applied_mutation WHERE user_id = ?1 AND mutation_id = ?2`

/** The statements that judge one mutation, apply it if it is to be applied, and read its answer. */
function judged(database: D1Database, user: string, { mutationId, kind, id, doc, savedAt }: Mutation, now: number): D1PreparedStatement[] {
  return [
    database.prepare(LOG).bind(user, mutationId, kind, id, now),
    database.prepare(WRITE).bind(user, mutationId, kind, id, doc === null ? null : JSON.stringify(doc), savedAt, doc === null ? now : null),
    database.prepare(READ).bind(user, mutationId),
  ]
}

/** The answer that a verdict of the tables stands for. */
function answerTo({ applied }: Record<string, unknown>): unknown {
  return { status: 'ok', version: applied }
}

/**
 * Applies a push at the server's time `now`, and gives each mutation its answer, in the order sent.
 *
 * The whole push is one batch, which D1 runs in order as one transaction: no other push can come between
 * a mutation being judged and its record being written.
 */
export async function push(database: D1Database, user: string, mutations: Array<Parsed<Mutation>>, now: number): Promise<PushAnswers> {
  const sent = mutations.flatMap((mutation) => (mutation.ok ? [mutation.value] : []))
  const results = await database.batch<Record<string, unknown>>([
    database.prepare(RAISE).bind(user),
    ...sent.flatMap((mutation) => judged(database, user, mutation, now)),
  ])
  const answers = parsePushAnswers({ answers: results.flatMap((result) => result.results).map(answerTo) }, mutations.length)
  if (!answers.ok) throw new Error('The tables gave what no push can be answered with')
  return answers.value
}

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
