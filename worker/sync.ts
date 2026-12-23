import {
  contentSize,
  MAX_CONTENT_BYTES,
  MAX_LIVE_RECORDS,
  type Mutation,
  type Parsed,
  parsePullAnswer,
  parsePushAnswers,
  type PullAnswer,
  type PushAnswers,
  type RejectReason,
} from '../src/sync/protocol'

/** A content as the table keeps it: its JSON, which nothing here looks into (rule S17). No text: deleted. */
const contentOf = (doc: unknown): unknown => (typeof doc === 'string' ? JSON.parse(doc) : null)

/** Raises the account's counter by one. The first push of an account starts it, at 1. */
const RAISE = 'INSERT INTO account_sync (user_id, seq) VALUES (?1, 1) ON CONFLICT (user_id) DO UPDATE SET seq = seq + 1'

/** The account's counter as the push that runs this has raised it: the version of everything it writes. */
const VERSION = '(SELECT seq FROM account_sync WHERE user_id = ?1)'

/**
 * One row that holds what the account has for a mutation, if anything: the note that it was applied (`a`),
 * and its record (`r`).
 */
const AS_THE_ACCOUNT_HAS_IT = `
  FROM (SELECT 1)
  LEFT JOIN applied_mutation a ON a.user_id = ?1 AND a.mutation_id = ?2
  LEFT JOIN record r ON r.user_id = ?1 AND r.kind = ?3 AND r.id = ?4`

/**
 * Whether a mutation was made from the record as the account has it. With a base (rule S9): the record is
 * at that version. Without one (rule S8): the account has no content for the record, which is so when it
 * has no row and when the row is the mark of a deleted record. Never NULL.
 */
const MADE_FROM_THE_ACCOUNTS_VERSION = 'CASE WHEN ?5 IS NULL THEN r.doc IS NULL ELSE r.version IS ?5 END'

/**
 * Whether applying a mutation would take the account past the records it may hold (rule S13). It would
 * when it gives content to a record that has none, whether the record is new or comes back from its mark,
 * and the account is at the limit. Marks are not counted.
 */
const WOULD_FILL_THE_ACCOUNT = '?6 AND r.doc IS NULL AND (SELECT count(*) FROM record WHERE user_id = ?1 AND deleted_at IS NULL) >= ?7'

/**
 * What is to happen to a mutation, by the rules S7 to S10 in their order, and then the limit of rule S13.
 * A mutation id that was applied to another record is no mutation sent again: no device makes one, and it is
 * rejected as invalid.
 */
const VERDICT = `
  CASE
    WHEN a.kind = ?3 AND a.id = ?4 THEN 'ok'
    WHEN a.version IS NOT NULL THEN 'invalid'
    WHEN NOT ${MADE_FROM_THE_ACCOUNTS_VERSION} THEN 'conflict'
    WHEN ${WOULD_FILL_THE_ACCOUNT} THEN 'account-full'
    ELSE 'apply'
  END`

/** Notes that a mutation is applied by this push, at this push's version, if it is to be applied. */
const LOG = `
  INSERT INTO applied_mutation (user_id, mutation_id, kind, id, version, applied_at)
  SELECT ?1, ?2, ?3, ?4, ${VERSION}, ?8 ${AS_THE_ACCOUNT_HAS_IT} WHERE ${VERDICT} = 'apply'`

/**
 * Writes the record of a mutation that this push has noted as applied, and of no other: the note has to
 * carry the mutation's id, its record and this push's version. The record is asked for although a push
 * holds a mutation id once (`parsePushBody`): should the parser and the tables ever disagree on whether two
 * ids are one, the note of one mutation still cannot let the record of another be written.
 */
const WRITE = `
  INSERT INTO record (user_id, kind, id, version, doc, saved_at, deleted_at)
  SELECT user_id, kind, id, version, ?5, ?6, ?7 FROM applied_mutation
  WHERE user_id = ?1 AND mutation_id = ?2 AND kind = ?3 AND id = ?4 AND version = ${VERSION}
  ON CONFLICT (user_id, kind, id) DO UPDATE
  SET version = excluded.version, doc = excluded.doc, saved_at = excluded.saved_at, deleted_at = excluded.deleted_at`

/**
 * Reads what a mutation is to be answered with, once it has been applied or left alone: the verdict, and
 * the record as the account has it now.
 */
const READ = `
  SELECT ${VERDICT} AS verdict, a.version AS applied, r.version AS version, r.doc AS doc, r.saved_at AS savedAt
  ${AS_THE_ACCOUNT_HAS_IT}`

/** The statements that judge one mutation, apply it if it is to be applied, and read its answer. */
function judged(database: D1Database, user: string, { mutationId, kind, id, base, doc, savedAt }: Mutation, now: number): D1PreparedStatement[] {
  // In the order the verdict numbers them: whose, which mutation, which record, made from what, whether it
  // gives the record content, and how many records with content an account may hold.
  const mutation = [user, mutationId, kind, id, base, doc === null ? 0 : 1, MAX_LIVE_RECORDS]
  return [
    database.prepare(LOG).bind(...mutation, now),
    database.prepare(WRITE).bind(user, mutationId, kind, id, doc === null ? null : JSON.stringify(doc), savedAt, doc === null ? now : null),
    database.prepare(READ).bind(...mutation),
  ]
}

/**
 * The answer that a verdict of the tables stands for. A verdict that is none of an answer's, which `apply`
 * is once the mutation should have been applied, and no verdict at all give what no answer is: the push
 * then fails as a whole.
 */
function answerTo({ verdict, applied, version, doc, savedAt }: Record<string, unknown> = {}): unknown {
  if (verdict === 'ok') return { status: 'ok', version: applied }
  if (verdict === 'conflict') return { status: 'conflict', current: version === null ? null : { version, doc: contentOf(doc), savedAt } }
  return { status: 'rejected', reason: verdict }
}

/**
 * Why a mutation is rejected whatever the account holds (rule S13): it did not parse, or its content is too
 * large. Any other mutation is handed back, to be judged by the tables.
 */
function rejectedUnseen(mutation: Parsed<Mutation>): RejectReason | Mutation {
  if (!mutation.ok) return 'invalid'
  const { doc } = mutation.value
  return doc !== null && contentSize(doc) > MAX_CONTENT_BYTES ? 'too-large' : mutation.value
}

/**
 * Applies a push at the server's time `now`, and gives each mutation its answer, in the order sent.
 *
 * The whole push is one batch, which D1 runs in order as one transaction: no other push can come between
 * a mutation being judged and its record being written. A mutation that is rejected unseen takes no part
 * in it, so it cannot touch the others.
 */
export async function push(database: D1Database, user: string, mutations: Array<Parsed<Mutation>>, now: number): Promise<PushAnswers> {
  const sent = mutations.map(rejectedUnseen)
  const results = await database.batch<Record<string, unknown>>([
    database.prepare(RAISE).bind(user),
    ...sent.flatMap((mutation) => (typeof mutation === 'string' ? [] : judged(database, user, mutation, now))),
  ])
  // Only the statements that read a verdict give rows: one each, in the order of their mutations.
  const verdicts = results.flatMap((result) => result.results)
  const answers = parsePushAnswers(
    { answers: sent.map((mutation) => (typeof mutation === 'string' ? { status: 'rejected', reason: mutation } : answerTo(verdicts.shift()))) },
    mutations.length,
  )
  if (!answers.ok) throw new Error('The tables gave what no push can be answered with')
  return answers.value
}

/**
 * What a pull is answered with (rule S14): every record of the account with a version above `since`, which
 * without a `since` is every record it has, the names of all that are not deleted, and the account's counter.
 *
 * The three are read in one batch, which D1 runs as one transaction: a push that lands meanwhile is wholly in
 * the answer or wholly after its cursor. What the tables gave is read with the parser the app reads the
 * answer with, so the Worker sends nothing the app would refuse.
 */
export async function pull(database: D1Database, user: string, since = 0): Promise<PullAnswer> {
  const [changed, live, counter] = await database.batch<Record<string, unknown>>([
    database
      .prepare('SELECT kind, id, version, doc, saved_at AS savedAt FROM record WHERE user_id = ?1 AND version > ?2 ORDER BY version, kind, id')
      .bind(user, since),
    database.prepare('SELECT kind, id FROM record WHERE user_id = ?1 AND deleted_at IS NULL ORDER BY kind, id').bind(user),
    database.prepare('SELECT coalesce((SELECT seq FROM account_sync WHERE user_id = ?1), 0) AS cursor').bind(user),
  ])
  const answer = parsePullAnswer({
    // The counter's one row is the answer's cursor.
    ...counter.results[0],
    changed: changed.results.map((record) => ({ ...record, doc: contentOf(record.doc) })),
    live: live.results.map(({ kind, id }) => [kind, id]),
  })
  if (!answer.ok) throw new Error('The tables hold what no pull can be answered with')
  return answer.value
}
