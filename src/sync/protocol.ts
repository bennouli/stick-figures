/**
 * What travels between the app and the server for sync, and the functions that read it.
 *
 * Two programs import this module: the app as `@/sync/protocol`, the Worker by its path
 * (`../src/sync/protocol.ts`). So it has to type-check under tsconfig.app.json and under tsconfig.worker.json,
 * which share neither a DOM nor the Workers types. It is plain TypeScript: no DOM, no React, no Workers
 * types, no import from elsewhere in `src/`, no dependency.
 */

/** The kinds of record that sync. */
export const KINDS = ['exercise', 'routine', 'settings', 'routine-prefs'] as const
export type Kind = (typeof KINDS)[number]

/**
 * A record's content: any JSON value except null. The server stores it and returns it unchanged, and never
 * looks inside (rule S17).
 *
 * Where a record can be without content the type is `Content | null`, and null means deleted. A field that
 * was left out is `undefined`, which is neither, so it can never pass for a delete.
 */
export type Content = NonNullable<unknown>

/** One change. It is sent until the server answers and never altered after it is made. */
export interface Mutation {
  /** 128 random bits, made on the device. Sending the mutation again gets the same answer (rule S7). */
  mutationId: string
  kind: Kind
  id: string
  /** The version this change was made from. null: the account never had the record. */
  base: number | null
  /** null: delete. */
  doc: Content | null
  /** The device's clock in ms. Only ever shown to the user, never compared. */
  savedAt: number
}

/** A record as the account holds it. `doc` null: deleted. */
export interface AccountVersion {
  version: number
  doc: Content | null
  savedAt: number
}

/** Why the server refused a mutation (rule S13). */
export const REJECT_REASONS = ['too-large', 'account-full', 'invalid'] as const
export type RejectReason = (typeof REJECT_REASONS)[number]

/** What the server answers to one mutation. */
export type PushAnswer =
  /** Applied, now or when it was first sent. `version` is the one it produced. */
  | { status: 'ok'; version: number }
  /** Not applied: the record is not at the mutation's `base`. `current` null: the account has no trace of the record. */
  | { status: 'conflict'; current: AccountVersion | null }
  | { status: 'rejected'; reason: RejectReason }

/** The body of `POST /api/sync`. Every sync request names the account the device is connected to (rule S18). */
export interface PushBody {
  account: string
  mutations: Mutation[]
}

/** What a push answers: one answer per mutation, in the order sent. */
export interface PushAnswers {
  answers: PushAnswer[]
}

/** The query of `GET /api/sync`. Without `since` the pull is a complete one. */
export interface PullQuery {
  account: string
  since?: number
}

/** What a pull answers. */
export interface PullAnswer {
  /** The account's counter now. */
  cursor: number
  /** Every record with a version above `since`, deleted ones included. */
  changed: Array<{ kind: Kind; id: string } & AccountVersion>
  /** Every record that is not deleted. */
  live: Array<[Kind, string]>
}

// The limits of rule S13.

/** The largest content a record may have, as `contentSize` measures it: 256 KB. */
export const MAX_CONTENT_BYTES = 256 * 1024
/** How many records that are not deleted an account may hold. */
export const MAX_LIVE_RECORDS = 2000
/** How many mutations one push may carry. */
export const MAX_MUTATIONS_PER_PUSH = 50
/** How long the id of a record or of a mutation may be, in characters as a string's `length` counts them. */
export const MAX_ID_LENGTH = 128

/**
 * How large a content is: the UTF-8 bytes of its JSON, the text the server stores for it. The server and
 * the app both measure with this, so they agree on what is too large.
 */
export function contentSize(doc: Content): number {
  const json = JSON.stringify(doc)
  let bytes = 0
  for (let i = 0; i < json.length; i++) bytes += utf8Bytes(json.charCodeAt(i))
  return bytes
}

/**
 * How many UTF-8 bytes one code unit of a JSON text stands for. A character beyond U+FFFF is a pair of
 * surrogates in a string and four bytes in UTF-8, so each of the two counts as two. A surrogate without its
 * partner never gets here: JSON.stringify writes it as an escape.
 */
function utf8Bytes(unit: number): number {
  if (unit < 0x80) return 1
  return unit < 0x800 || isSurrogate(unit) ? 2 : 3
}

const isSurrogate = (unit: number) => unit >= 0xd800 && unit <= 0xdfff

/** The codes an error answer of the server carries, as `{ "error": "<code>" }`, each with its HTTP status. */
export const ERROR_STATUS = {
  'bad-request': 400,
  'not-signed-in': 401,
  'bad-origin': 403,
  'not-found': 404,
  'wrong-account': 409,
  'server-error': 500,
  'auth-not-configured': 503,
} as const
export type ErrorCode = keyof typeof ERROR_STATUS
