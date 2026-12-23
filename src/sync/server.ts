/**
 * The server as a device reaches it: the two sync routes, and what a request to one of them can come back
 * with. A sync run talks to this and to nothing else, so its server can be the Worker over the network or,
 * in a test, a server in memory.
 */

import type { ErrorCode, PullAnswer, PullQuery, PushAnswers, PushBody } from './protocol'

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
