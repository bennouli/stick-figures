/**
 * The server as a device reaches it: the two sync routes, and what a request to one of them can come back
 * with. A sync run talks to this and to nothing else, so its server can be the Worker over the network or,
 * in a test, a server in memory.
 */

import { ERROR_STATUS, type ErrorCode, type Parsed, parsePullAnswer, parsePushAnswers, type PullAnswer, type PullQuery, type PushAnswers, type PushBody } from './protocol'

/**
 * Why a request has no answer to work with: the code of the server's error answer, or `no-answer` when
 * nothing came back that this version of the app can read (no network, a server that is down, a proxy's
 * error page, an answer in a shape from a newer server).
 */
export type Failure = ErrorCode | 'no-answer'

/** What a sync request came back with. Look at `ok` first. */
export type Reply<T> = { ok: true; value: T } | { ok: false; error: Failure }

/** The two sync routes. Both resolve whatever happens: a request that fails is a `Reply` that is not ok. */
export interface SyncRoutes {
  /** `POST /api/sync`: sends mutations, and gets one answer for each, in the order sent. */
  push(body: PushBody): Promise<Reply<PushAnswers>>
  /** `GET /api/sync`: asks what changed in the account since a cursor, or for everything. */
  pull(query: PullQuery): Promise<Reply<PullAnswer>>
}

/** Where the Worker answers the two sync routes. */
const SYNC = '/api/sync'

const unanswered: Reply<never> = Object.freeze({ ok: false, error: 'no-answer' })

const isErrorCode = (code: unknown): code is ErrorCode => typeof code === 'string' && Object.hasOwn(ERROR_STATUS, code)

/** The code of an error answer of the server's: one this version knows, under the status that is its own. */
function errorIn(body: unknown, status: number): Reply<never> {
  const error: unknown = typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined
  return isErrorCode(error) && ERROR_STATUS[error] === status ? { ok: false, error } : unanswered
}

/**
 * What a request came back with, read once, here, where it enters the app. An answer counts only when it
 * has the shape this version knows, and an error only when it is the server's own: a status alone says
 * nothing, since a proxy or the sign-in page of a network can answer with any (rule Y13).
 */
async function replyTo<T>(request: () => Promise<Response>, parse: (body: unknown) => Parsed<T>): Promise<Reply<T>> {
  try {
    const response = await request()
    const body: unknown = await response.json()
    if (!response.ok) return errorIn(body, response.status)
    const answer = parse(body)
    return answer.ok ? answer : unanswered
  } catch {
    // No network, or a body that is no JSON.
    return unanswered
  }
}

/**
 * The server over the network: the Worker's two sync routes, asked with `fetch`. The session travels in
 * the browser's cookie, which a request to the app's own origin carries by itself.
 */
export function serverOverTheNetwork(ask: typeof fetch = (...request) => fetch(...request)): SyncRoutes {
  return {
    push: (body) => replyTo(() => ask(SYNC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), (answer) => parsePushAnswers(answer, body.mutations.length)),
    pull: ({ account, since }) => replyTo(() => ask(`${SYNC}?${new URLSearchParams(since === undefined ? { account } : { account, since: String(since) })}`), parsePullAnswer),
  }
}
