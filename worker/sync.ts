import {
  contentSize,
  MAX_ACCOUNT_BYTES,
  MAX_ACCOUNT_ROWS,
  MAX_CONTENT_BYTES,
  MAX_LIVE_RECORDS,
  MAX_MUTATIONS_PER_DAY,
  MAX_PULL_CONTENT_BYTES,
  MAX_PULL_RECORDS,
  type Mutation,
  type Parsed,
  parsePullAnswer,
  parsePushAnswers,
  type PullAnswer,
  type PushAnswers,
  type RejectReason,
} from '../src/sync/protocol'

const DAY = 24 * 60 * 60 * 1000

/** A content as the table keeps it: its JSON, which nothing here looks into (rule S17). No text: deleted. */
const contentOf = (doc: unknown): unknown => (typeof doc === 'string' ? JSON.parse(doc) : null)

/**
 * Begins a push: raises the account's counter by one, and settles whether the account may have the push's
 * mutations applied today (rule S13). The first push of an account starts its counter, at 1.
 *
 * `applied` counts the mutations applied on `day`, and starts at 0 with a new day. `over_the_day` says for the
 * push that is running whether its mutations would take that past the limit, were all of them applied that have
 * not been before. It is settled here, before any is applied, so it is one answer for the whole push.
 */
const begin = (mutationIds: number) => {
  const known = Array.from({ length: mutationIds }, (_, at) => `?${at + 4}`).join()
  const today = 'CASE WHEN excluded.day > day THEN 0 ELSE applied END'
  return `
    INSERT INTO account_sync (user_id, seq, day) VALUES (?1, 1, ?2)
    ON CONFLICT (user_id) DO UPDATE SET
      seq = seq + 1,
      day = max(day, excluded.day),
      applied = ${today},
      over_the_day = ${today} + ${mutationIds}
        - (SELECT count(*) FROM applied_mutation WHERE user_id = ?1 AND mutation_id IN (${known})) > ?3`
}

/** The account's counter as the push that runs this has raised it: the version of everything it writes. */
const VERSION = '(SELECT seq FROM account_sync WHERE user_id = ?1)'

/**
 * One row that holds what the account has for a mutation: its counter and its totals (`s`), and if there are
 * any the note that the mutation was applied (`a`) and its record (`r`).
 */
const AS_THE_ACCOUNT_HAS_IT = `
  FROM account_sync s
  LEFT JOIN applied_mutation a ON a.user_id = s.user_id AND a.mutation_id = ?2
  LEFT JOIN record r ON r.user_id = s.user_id AND r.kind = ?3 AND r.id = ?4
  WHERE s.user_id = ?1`

/** Whether the account has no trace of the record: neither its content nor its deletion mark. */
const NO_TRACE = 'r.version IS NULL'

/**
 * Whether a mutation was made from the record as the account has it. With a base (rule S9): the record is
 * at that version. Without one (rule S8): the account has no content for the record, which is so when it
 * has no row and when the row is a deletion mark. Never NULL.
 */
const MADE_FROM_THE_ACCOUNTS_VERSION = 'CASE WHEN ?5 IS NULL THEN r.doc IS NULL ELSE r.version IS ?5 END'

/** By how many bytes a mutation changes what the account holds. */
const MORE_BYTES = '(?6 - coalesce(r.size, 0))'

/**
 * Whether applying a mutation would take the account past what it may hold (rule S13):
 *
 * - the records with content, if it gives content to a record that has none, whether the record is new or comes
 *   back from its deletion mark;
 * - the records and deletion marks together, if the account has no trace of the record yet;
 * - the bytes of all contents, if it makes the record's content larger.
 *
 * A delete does none of these.
 */
const WOULD_FILL_THE_ACCOUNT = `?6 > 0 AND (
  (r.doc IS NULL AND s.records >= ?7)
  OR (${NO_TRACE} AND s.records + s.deletion_marks >= ?8)
  OR (${MORE_BYTES} > 0 AND s.bytes + ${MORE_BYTES} > ?9))`

/**
 * What is to happen to a mutation, by the rules S7 to S10 in their order, and then the limits of rule S13.
 * A mutation id that was applied to another record is no mutation sent again: no device makes one, and it is
 * rejected as invalid. A delete of a record that the account has no trace of has nothing to do.
 */
const VERDICT = `
  CASE
    WHEN a.kind = ?3 AND a.id = ?4 THEN 'ok'
    WHEN a.version IS NOT NULL THEN 'invalid'
    WHEN s.over_the_day THEN 'too-many'
    WHEN ?6 = 0 AND ${NO_TRACE} THEN 'nothing-to-delete'
    WHEN NOT ${MADE_FROM_THE_ACCOUNTS_VERSION} THEN 'conflict'
    WHEN ${WOULD_FILL_THE_ACCOUNT} THEN 'account-full'
    ELSE 'apply'
  END`

/** Notes that a mutation is applied by this push, at this push's version, if it is to be applied. */
const LOG = `
  INSERT INTO applied_mutation (user_id, mutation_id, kind, id, version, applied_at)
  SELECT ?1, ?2, ?3, ?4, s.seq, ?10 ${AS_THE_ACCOUNT_HAS_IT} AND ${VERDICT} = 'apply'`

/**
 * The note that this push has applied a mutation, and no other note: it has to carry the mutation's id, its
 * record and this push's version. The record is asked for although a push holds a mutation id once
 * (`parsePushBody`): should the parser and the tables ever disagree on whether two ids are one, the note of one
 * mutation still cannot let the record of another be written.
 */
const NOTED = `a.user_id = ?1 AND a.mutation_id = ?2 AND a.kind = ?3 AND a.id = ?4 AND a.version = ${VERSION}`

/**
 * Counts a mutation that this push has noted as applied into the account's totals: what the account will hold
 * of the record, less what it held of it so far. So it runs before the record is written.
 */
const COUNT = `
  UPDATE account_sync SET
    applied = applied + 1,
    records = records + (?5 > 0) - (r.deleted_at IS NULL AND r.version IS NOT NULL),
    deletion_marks = deletion_marks + (?5 = 0) - (r.deleted_at IS NOT NULL),
    bytes = bytes + ?5 - coalesce(r.size, 0)
  FROM applied_mutation a LEFT JOIN record r ON r.user_id = a.user_id AND r.kind = a.kind AND r.id = a.id
  WHERE account_sync.user_id = ?1 AND ${NOTED}`

/** Writes the record of a mutation that this push has noted as applied. */
const WRITE = `
  INSERT INTO record (user_id, kind, id, version, doc, size, saved_at, deleted_at)
  SELECT a.user_id, a.kind, a.id, a.version, ?5, ?6, ?7, ?8 FROM applied_mutation a WHERE ${NOTED}
  ON CONFLICT (user_id, kind, id) DO UPDATE
  SET version = excluded.version, doc = excluded.doc, size = excluded.size, saved_at = excluded.saved_at, deleted_at = excluded.deleted_at`

/**
 * Reads what a mutation is to be answered with, once it has been applied or left alone: the verdict, this
 * push's version, and the record as the account has it now. Its content is read for a conflict alone, which is
 * the one answer that carries it.
 */
const READ = `
  SELECT verdict, applied, now, version, CASE verdict WHEN 'conflict' THEN doc END AS doc, savedAt FROM (
    SELECT ${VERDICT} AS verdict, a.version AS applied, s.seq AS now, r.version AS version, r.doc AS doc, r.saved_at AS savedAt
    ${AS_THE_ACCOUNT_HAS_IT})`

/** The statements that judge one mutation, apply it if it is to be applied, and read its answer. */
function judged(database: D1Database, user: string, { mutationId, kind, id, base, doc, savedAt }: Mutation, now: number): D1PreparedStatement[] {
  const mutation = [user, mutationId, kind, id]
  const size = doc === null ? 0 : contentSize(doc)
  // In the order the verdict numbers them: whose, which mutation, which record, made from what, how many bytes
  // of content it gives the record (none: a delete), and what an account may hold.
  const toJudge = [...mutation, base, size, MAX_LIVE_RECORDS, MAX_ACCOUNT_ROWS, MAX_ACCOUNT_BYTES]
  return [
    database.prepare(LOG).bind(...toJudge, now),
    database.prepare(COUNT).bind(...mutation, size),
    database.prepare(WRITE).bind(...mutation, doc === null ? null : JSON.stringify(doc), size, savedAt, doc === null ? now : null),
    database.prepare(READ).bind(...toJudge),
  ]
}

/**
 * The answer that a verdict of the tables stands for. A verdict that is none of an answer's, which `apply`
 * is once the mutation should have been applied, and no verdict at all give what no answer is: the push
 * then fails as a whole.
 */
function answerTo({ verdict, applied, now, version, doc, savedAt }: Record<string, unknown> = {}): unknown {
  if (verdict === 'ok') return { status: 'ok', version: applied }
  if (verdict === 'nothing-to-delete') return { status: 'ok', version: now }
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
 * Applies a push at the server's time `now`, and gives each mutation its answer, in the order sent. Or applies
 * nothing and says `too-many`, when it could take the account past the mutations it may have applied in a day.
 *
 * The whole push is one batch, which D1 runs in order as one transaction: no other push can come between
 * a mutation being judged and its record being written. A mutation that is rejected unseen takes no part
 * in it, so it cannot touch the others.
 */
export async function push(database: D1Database, user: string, mutations: Array<Parsed<Mutation>>, now: number): Promise<PushAnswers | 'too-many'> {
  const sent = mutations.map(rejectedUnseen)
  const seen = sent.filter((mutation) => typeof mutation !== 'string')
  const results = await database.batch<Record<string, unknown>>([
    database.prepare(begin(seen.length)).bind(user, Math.floor(now / DAY), MAX_MUTATIONS_PER_DAY, ...seen.map(({ mutationId }) => mutationId)),
    ...seen.flatMap((mutation) => judged(database, user, mutation, now)),
  ])
  // Only the statements that read a verdict give rows: one each, in the order of their mutations.
  const verdicts = results.flatMap((result) => result.results)
  if (verdicts.some(({ verdict }) => verdict === 'too-many')) return 'too-many'
  const answers = parsePushAnswers(
    { answers: sent.map((mutation) => (typeof mutation === 'string' ? { status: 'rejected', reason: mutation } : answerTo(verdicts.shift()))) },
    mutations.length,
  )
  if (!answers.ok) throw new Error('The tables gave what no push can be answered with')
  return answers.value
}

/**
 * The version that one answer to a pull goes up to (rule S14), of the versions above `since` (?2). `since` itself
 * when there are none.
 *
 * It looks at the next records in the order of their versions, one more (?3) than an answer holds, and asks of
 * each version how many records there are up to its end, and how many bytes of contents before it. The answer ends
 * with the last version up to whose end it holds no more records than it may, and before which its contents are
 * below the bytes (?4) that end it. A version that is cut off by the one record more is over the first number, so
 * no version is ever split. One version alone never is: a push writes no more records than an answer holds.
 *
 * All of it is in the index on the user, the version and the size: no content is read to find the end.
 */
const END = `coalesce((
  SELECT max(version) FROM (
    SELECT version,
      count(*) OVER (ORDER BY version) AS records,
      coalesce(sum(size) OVER (ORDER BY version RANGE BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS bytes_before
    FROM (SELECT version, size FROM record WHERE user_id = ?1 AND version > ?2 ORDER BY version LIMIT ?3)
  ) WHERE records < ?3 AND bytes_before < ?4), ?2)`

/** Whether the account has more after that. */
const MORE = `EXISTS (SELECT 1 FROM record WHERE user_id = ?1 AND version > ${END})`

/** The records of the answer, lowest versions first. */
const CHANGED = `
  SELECT kind, id, version, doc, saved_at AS savedAt FROM record
  WHERE user_id = ?1 AND version > ?2 AND version <= ${END} ORDER BY version`

/** The names of the records that are not deleted, for the last answer alone. */
const LIVE_UNLESS_MORE = `SELECT kind, id FROM record WHERE user_id = ?1 AND deleted_at IS NULL AND NOT ${MORE} ORDER BY kind, id`

/**
 * Whether there is more, and the cursor: where a part ends, or with the last answer the account's counter. An
 * account that nothing was pushed to has none, and is at 0.
 */
const CURSOR = `
  SELECT more, CASE WHEN more THEN ${END} ELSE coalesce((SELECT seq FROM account_sync WHERE user_id = ?1), 0) END AS cursor
  FROM (SELECT ${MORE} AS more)`

/**
 * What a pull is answered with (rule S14): the next records of the account with a version above `since`,
 * which without a `since` starts with the first it has. When they are all that is left, it is the last
 * answer, with the names of the records that are not deleted and the account's counter. Otherwise it is a
 * part, which ends at a version, and the device pulls again from there.
 *
 * Everything is read in one batch, which D1 runs as one transaction: a push that lands meanwhile is wholly in
 * the answer or wholly after its cursor. What the tables gave is read with the parser the app reads the
 * answer with, so the Worker sends nothing the app would refuse.
 */
export async function pull(database: D1Database, user: string, since = 0): Promise<PullAnswer> {
  const asked = [user, since, MAX_PULL_RECORDS + 1, MAX_PULL_CONTENT_BYTES]
  const [changed, live, end] = await database.batch<Record<string, unknown>>([CHANGED, LIVE_UNLESS_MORE, CURSOR].map((statement) => database.prepare(statement).bind(...asked)))
  const [{ more, cursor }] = end.results
  const answer = parsePullAnswer({
    more: more === 1,
    cursor,
    changed: changed.results.map((record) => ({ ...record, doc: contentOf(record.doc) })),
    live: live.results.map(({ kind, id }) => [kind, id]),
  })
  if (!answer.ok) throw new Error('The tables hold what no pull can be answered with')
  return answer.value
}
