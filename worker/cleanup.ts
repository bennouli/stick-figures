const DAY = 24 * 60 * 60 * 1000

/** How long the deletion mark of a record and the note of an applied mutation are kept. */
const KEPT_FOR = 30 * DAY

/**
 * Removes what the server no longer needs, as of the time `now` (rule S15), and nothing that is younger:
 *
 * - the deletion marks of records deleted more than 30 days ago, and the notes of mutations applied more than
 *   30 days ago. A device that was away for longer finds the record gone from the list of live ones, and gets a
 *   mutation it sends again judged anew.
 * - what sign-in leaves behind: sessions and codes that have run out, and the records of sent codes and of
 *   sign-in attempts that are older than a day, which is as far back as any limit looks.
 *
 * One batch, so all of it or none. Run again at the same time, it finds nothing left to remove. An account's
 * counter is never removed: a version must not come twice (rule S11).
 *
 * Better Auth writes a time as ISO text in `session` and `verification`, and as milliseconds in `rateLimit`.
 * The first two are compared as text, which for this one format is the order of time.
 */
export async function cleanUp(database: D1Database, now: number): Promise<void> {
  const instant = new Date(now).toISOString()
  await database.batch([
    database.prepare('DELETE FROM record WHERE deleted_at < ?1').bind(now - KEPT_FOR),
    database.prepare('DELETE FROM applied_mutation WHERE applied_at < ?1').bind(now - KEPT_FOR),
    database.prepare('DELETE FROM session WHERE expiresAt < ?1').bind(instant),
    database.prepare('DELETE FROM verification WHERE expiresAt < ?1').bind(instant),
    database.prepare('DELETE FROM codeRequest WHERE sentAt < ?1').bind(now - DAY),
    database.prepare('DELETE FROM rateLimit WHERE lastRequest < ?1').bind(now - DAY),
  ])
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
