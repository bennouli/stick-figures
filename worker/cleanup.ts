const DAY = 24 * 60 * 60 * 1000

/** How long the deletion mark of a record and the note of an applied mutation are kept. */
const KEPT_FOR = 30 * DAY

/** How many rows of sync one statement removes at most: so many that D1 is done with them well within its time. */
const PORTION = 1000

/** Removes what sign-in leaves behind, in one batch. */
async function cleanUpSignIn(database: D1Database, now: number): Promise<void> {
  const instant = new Date(now).toISOString()
  await database.batch([
    database.prepare('DELETE FROM session WHERE expiresAt < ?1').bind(instant),
    database.prepare('DELETE FROM verification WHERE expiresAt < ?1').bind(instant),
    database.prepare('DELETE FROM codeRequest WHERE sentAt < ?1').bind(now - DAY),
    database.prepare('DELETE FROM rateLimit WHERE lastRequest < ?1').bind(now - DAY),
  ])
}

/** The next deletion marks to remove, oldest first: the same ones for every statement of a batch until they are removed. */
const NEXT_MARKS = 'SELECT rowid, user_id FROM record WHERE deleted_at < ?1 ORDER BY deleted_at, rowid LIMIT ?2'

/** Takes the next deletion marks out of the totals of their accounts (rule S13). Runs before they are removed. */
const UNCOUNT = `
  UPDATE account_sync SET deletion_marks = deletion_marks - gone.marks
  FROM (SELECT user_id, count(*) AS marks FROM (${NEXT_MARKS}) GROUP BY user_id) AS gone
  WHERE account_sync.user_id = gone.user_id`

/**
 * Runs a batch that removes at most `portion` rows, again and again until there are fewer left than that. Its last
 * statement is the one that removes. Each batch is whole by itself, so a cleanup that is cut off has removed what
 * it got to, and the next one goes on from there.
 */
async function inPortions(database: D1Database, statements: string[], before: number, portion: number): Promise<void> {
  for (;;) {
    const results = await database.batch(statements.map((statement) => database.prepare(statement).bind(before, portion)))
    if ((results.at(-1)?.meta.changes ?? 0) < portion) return
  }
}

/**
 * Removes what the server no longer needs, as of the time `now` (rule S15), and nothing that is younger:
 *
 * - the deletion marks of records deleted more than 30 days ago, and the notes of mutations applied more than
 *   30 days ago. A device that was away for longer finds the record gone from the list of live ones, and gets a
 *   mutation it sends again judged anew.
 * - what sign-in leaves behind: sessions and codes that have run out, and the records of sent codes and of
 *   sign-in attempts that are older than a day, which is as far back as any limit looks.
 *
 * The three are apart, so that one that fails keeps no other from being done; then the cleanup fails with the
 * first failure. Run again, or at the same time, it finds nothing left to remove. An account's counter is never
 * removed: a version must not come twice (rule S11).
 *
 * Better Auth writes a time as ISO text in `session` and `verification`, and as milliseconds in `rateLimit`.
 * The first two are compared as text, which for this one format is the order of time.
 */
export async function cleanUp(database: D1Database, now: number, portion = PORTION): Promise<void> {
  const before = now - KEPT_FOR
  const done = await Promise.allSettled([
    cleanUpSignIn(database, now),
    inPortions(database, [UNCOUNT, `DELETE FROM record WHERE rowid IN (SELECT rowid FROM (${NEXT_MARKS}))`], before, portion),
    inPortions(database, ['DELETE FROM applied_mutation WHERE rowid IN (SELECT rowid FROM applied_mutation WHERE applied_at < ?1 LIMIT ?2)'], before, portion),
  ])
  for (const one of done) if (one.status === 'rejected') throw one.reason
}

/**
 * What the Worker does when its cron trigger fires (wrangler.jsonc): it cleans up, as of the time the trigger
 * was set for. A Worker without a database has no accounts (rule S3) and nothing to clean.
 */
export function dailyCleanup(env: Pick<Cloudflare.Env, 'DB'>) {
  return async ({ scheduledTime }: Pick<ScheduledController, 'scheduledTime'>): Promise<void> => {
    if (env.DB) await cleanUp(env.DB, scheduledTime)
  }
}
