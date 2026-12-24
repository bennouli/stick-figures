import { createScheduledController } from 'cloudflare:test'
import { vi } from 'vitest'
import { ERROR_STATUS, type ErrorCode, MAX_MUTATIONS_PER_PUSH, type Parsed, parsePullAnswer, parsePushAnswers } from '../../src/sync/protocol'
import type { Answered, SignedInDevice, SyncServer } from '../../src/test/sync.contract'
import worker from '../index'
import { database } from './database'
import { type Browser, type Server, signIn } from './server'

const DAY = 24 * 60 * 60 * 1000

/**
 * The Worker as the sync contract suite sees it: every device a browser that signed in with a code.
 *
 * Time passes on the test's clock, which the test file has to have taken over (`vi.useFakeTimers`), and the
 * daily cleanup runs the way Cloudflare runs it: through the Worker's scheduled handler.
 */
export function syncServer(on: Server): SyncServer {
  return {
    signInToNewAccount: async () => device(await signIn(on)),
    letDaysPass: async (days) => {
      if (!vi.isFakeTimers()) throw new Error('Time can only pass on a clock that the test has taken over')
      vi.setSystemTime(Date.now() + days * DAY)
      await worker.scheduled(createScheduledController({ scheduledTime: Date.now() }))
    },
    leaveDeletionMarks,
  }
}

/** Writes what so many creates and deletes leave: fifty deletion marks a version, as fifty go into a push, and the totals that count them. */
async function leaveDeletionMarks(account: string, count: number): Promise<void> {
  const versions = Math.ceil(count / MAX_MUTATIONS_PER_PUSH)
  await database().batch([
    database().prepare('INSERT INTO account_sync (user_id, seq) VALUES (?1, 0) ON CONFLICT DO NOTHING').bind(account),
    database()
      .prepare(
        `WITH RECURSIVE marks (at) AS (SELECT 0 UNION ALL SELECT at + 1 FROM marks WHERE at + 1 < ?2)
         INSERT INTO record (user_id, kind, id, version, saved_at, deleted_at)
         SELECT ?1, 'exercise', 'deleted-' || seq || '-' || at, seq + 1 + at % ?3, ?4, ?4 FROM marks, account_sync WHERE user_id = ?1`,
      )
      .bind(account, count, versions, Date.now()),
    database().prepare('UPDATE account_sync SET seq = seq + ?3, deletion_marks = deletion_marks + ?2 WHERE user_id = ?1').bind(account, count, versions),
  ])
}

/** A signed-in browser as a device that syncs: its requests go to the sync routes, as JSON. */
export async function device(browser: Browser): Promise<SignedInDevice> {
  const account = await browser.account()
  if (!account) throw new Error('The browser is not signed in')
  return {
    account: account.id,
    push: async (body) => answered(await browser.post('/api/sync', body), (answer) => parsePushAnswers(answer, mutationsIn(body))),
    pull: async ({ account, since }) => {
      const query = new URLSearchParams(since === undefined ? { account } : { account, since: String(since) })
      return answered(await browser.get(`/api/sync?${query}`), parsePullAnswer)
    },
  }
}

/** How many mutations a push carries. One that carries no list of them is not answered with answers. */
function mutationsIn(body: unknown): number {
  const mutations: unknown = (body as { mutations?: unknown } | null)?.mutations
  return Array.isArray(mutations) ? mutations.length : 0
}

const isErrorCode = (code: unknown): code is ErrorCode => typeof code === 'string' && code in ERROR_STATUS

/**
 * What the Worker answered, read the way the app reads it: an answer through the protocol module's parser, an
 * error by its code. Anything else fails the test: an answer the app could not read, a code it does not know,
 * a status that is not the code's.
 */
async function answered<T>(response: Response, parse: (body: unknown) => Parsed<T>): Promise<Answered<T>> {
  const body: unknown = await response.json()
  const answer = response.ok ? parse(body) : { ok: false as const }
  if (answer.ok) return answer
  const error: unknown = (body as { error?: unknown } | null)?.error
  if (!isErrorCode(error) || ERROR_STATUS[error] !== response.status) {
    throw new Error(`The Worker answered ${response.status} with what the app cannot read: ${JSON.stringify(body)}`)
  }
  return { ok: false, error }
}
