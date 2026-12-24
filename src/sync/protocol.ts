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

/** The query of `GET /api/sync`. */
export interface PullQuery {
  account: string
  /**
   * The cursor that the records are asked from: of the last pull, or of the part before. Without it the
   * answer starts with the first record the account has, which is how a complete pull begins.
   */
  since?: number
}

/** A record that a pull returns: which one it is, and the account's version of it. */
export type ChangedRecord = { kind: Kind; id: string } & AccountVersion

/**
 * A part of what a pull asked for: the answer when more records have changed than one answer holds. The
 * device stores it and pulls again from its cursor.
 */
export interface PullPart {
  more: true
  /** The version of the last record in `changed`: where the next pull goes on. */
  cursor: number
  /** The next records with a version above `since`, deleted ones included, lowest versions first. Never a part of a version. */
  changed: ChangedRecord[]
  /** A part names no live records: which records the account still has, only the last answer says. */
  live: []
}

/** The last answer of a pull, and the only one when no more has changed than one answer holds. */
export interface LastPull {
  more: false
  /** The account's counter now. */
  cursor: number
  /** The rest of the records with a version above `since`, deleted ones included, lowest versions first. */
  changed: ChangedRecord[]
  /** Every record that is not deleted. */
  live: Array<[Kind, string]>
}

/** What a pull answers (rule S14). */
export type PullAnswer = PullPart | LastPull

// The limits of rule S13.

/** The largest content a record may have, as `contentSize` measures it: 256 KB. */
export const MAX_CONTENT_BYTES = 256 * 1024
/** How many records that are not deleted an account may hold. */
export const MAX_LIVE_RECORDS = 2000
/** How many bytes of contents, as `contentSize` measures them, an account may hold in all its records together: 10 MB. */
export const MAX_ACCOUNT_BYTES = 10 * 1024 * 1024
/** How many records an account may have a trace of on the server: the ones it holds and the marks of deleted ones. */
export const MAX_ACCOUNT_ROWS = 10_000
/** How many mutations an account may have applied in one day by UTC. */
export const MAX_MUTATIONS_PER_DAY = 5000
/** How many mutations one push may carry. */
export const MAX_MUTATIONS_PER_PUSH = 50
/**
 * How many bytes of contents, as `contentSize` measures them, one push may carry (rule Y16): 1 MB. A device puts
 * no more into one, and the server reads no body that could hold more (`MAX_PUSH_BYTES`). It is above
 * `MAX_CONTENT_BYTES`, so every content that syncs fits into a push.
 */
export const MAX_PUSH_CONTENT_BYTES = 1024 * 1024
/** How long the id of a record or of a mutation may be, in characters as a string's `length` counts them. */
export const MAX_ID_LENGTH = 128
/**
 * How many changed records one answer to a pull may hold (rule S14).
 *
 * It may equal `MAX_MUTATIONS_PER_PUSH` and must never be below it. A push writes all its records at one
 * version, an answer never holds a part of a version, and a part's cursor is a version. So an answer needs
 * room for everything one push can write: with less, a pull could never get past such a push.
 */
export const MAX_PULL_RECORDS = 50
/**
 * After how many bytes of contents an answer to a pull ends (rule S14): 1 MB. The version that reaches it is
 * still wholly in the answer, so an answer can hold up to one push more than this.
 */
export const MAX_PULL_CONTENT_BYTES = 1024 * 1024
/**
 * The largest body a push may have, in bytes: the contents that one push may carry, and 128 KB for everything
 * around them. A content travels as the text that `contentSize` measures: `JSON.stringify` writes it inside a
 * push as it writes it alone, and nothing escapes it a second time. So no push that a device puts together is
 * larger, and the server need not read a body that is over it.
 *
 * What is around a content takes at most 1,651 bytes a mutation, 82,550 for fifty: two ids of 128 characters
 * at up to six bytes each (a control character is written as `\u0000`), and 115 bytes of
 * names, the longest kind and the longest numbers. That is why 64 KB would be too little.
 */
export const MAX_PUSH_BYTES = MAX_PUSH_CONTENT_BYTES + 128 * 1024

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

/**
 * A content as the one text that every content equal to it as a JSON value has too: its JSON, with the fields
 * of every object in the order of their names. A field that says nothing (`undefined`) is left out, as it is
 * on the way to the account. Where there is no content the text is that of null, which no content has.
 */
const inOneOrder = (doc: Content | null): string => JSON.stringify(doc, (_name, value: unknown) => (isObject(value) && !Array.isArray(value) ? byName(value) : value))

/** The same fields in the order of their names. */
const byName = (fields: Record<string, unknown>) => Object.fromEntries(Object.keys(fields).sort().map((name) => [name, fields[name]]))

/**
 * Whether two versions have the same content: their documents are equal as JSON values, the order of keys
 * aside. This is the one place that says so, for a conflict that is none (rule Y6) and for a swap that ends
 * (rule Y9). Two versions without content, which are deleted ones, are the same too.
 */
export const sameContent = (one: Content | null, other: Content | null): boolean => inOneOrder(one) === inOneOrder(other)

/** The codes an error answer of the server carries, as `{ "error": "<code>" }`, each with its HTTP status. */
export const ERROR_STATUS = {
  'bad-request': 400,
  'not-signed-in': 401,
  'bad-origin': 403,
  'not-found': 404,
  'wrong-account': 409,
  'too-large': 413,
  'too-many': 429,
  'server-error': 500,
  'auth-not-configured': 503,
} as const
export type ErrorCode = keyof typeof ERROR_STATUS

/**
 * What a parser gives back: the value it read, or that the input does not have the shape. Look at `ok`
 * first. Input that is merely wrong is never thrown.
 */
export type Parsed<T> = { ok: true; value: T } | { ok: false }

// The parts a parser is made of. The ones that are exported also serve the parsers of what the app reads from
// elsewhere: from IndexedDB, from localStorage and from the account routes.

/** One object for every failure, so it is frozen: what one caller did to it, the next one would get. */
export const failed: Parsed<never> = Object.freeze({ ok: false })
export const parsed = <T>(value: T): Parsed<T> => ({ ok: true, value })

export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** The fields of what came from outside. What is no object has none, so every check of a field fails. */
export const fieldsOf = (value: unknown): Record<string, unknown> => (isObject(value) ? value : {})

const isErrorCode = (code: unknown): code is ErrorCode => typeof code === 'string' && Object.hasOwn(ERROR_STATUS, code)

/**
 * Reads the code of an error answer from the body of a response and the status it came with. It is one
 * only when the code is one this version knows and the status is the one that belongs to it: anybody on
 * the way can answer with a status, but only the server answers with both.
 */
export function parseErrorAnswer(body: unknown, status: number): Parsed<ErrorCode> {
  const { error } = fieldsOf(body)
  return isErrorCode(error) && ERROR_STATUS[error] === status ? parsed(error) : failed
}

export const isKind = (value: unknown): value is Kind => KINDS.some((kind) => kind === value)

/**
 * Whether a text is well-formed Unicode: it holds no half of a character that takes two halves (a surrogate)
 * without its other half. JavaScript tells two texts apart that differ only in such a half. A database
 * stores text as UTF-8, which has no form for one: there the two can become one text, or come back as
 * another text than was sent. So a name that the server looks a row up by has to be well-formed.
 * (`String.prototype.isWellFormed` says the same, from ES2024 on.)
 */
const isWellFormed = (text: string): boolean => !/\p{Surrogate}/u.test(text)

/** A text that says something: what every id and every address is at least. */
export const isNonEmptyText = (value: unknown): value is string => typeof value === 'string' && value !== ''

/** The id of a record or of a mutation as it may travel: well-formed text that is not empty and within the limit. */
export const isId = (value: unknown): value is string => isNonEmptyText(value) && value.length <= MAX_ID_LENGTH && isWellFormed(value)

/**
 * The id of an account: well-formed text that is not empty. Whether it is the right one is the server's to
 * say (rule S18).
 */
const isAccount = (value: unknown): value is string => isNonEmptyText(value) && isWellFormed(value)

/** A version, a cursor, a counter or a `since`: a whole number of at least 0, small enough to be told from its neighbours. */
export const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export const isBase = (value: unknown): value is number | null => value === null || isCount(value)

/** A content or null. A field that was left out is neither. */
export const isDoc = (value: unknown): value is Content | null => value !== undefined

/** The clock of a device, in ms: a time that JavaScript has a date for. */
export const isSavedAt = (value: unknown): value is number => typeof value === 'number' && !Number.isNaN(new Date(value).getTime())

/**
 * Reads one mutation: from a push, or from where a device stored it. Its `doc` is taken as it is.
 * It does not parse when a field is missing or is not what `Mutation` says: an unknown kind, an id or a
 * `mutationId` that is empty or longer than `MAX_ID_LENGTH`, a `base` that is neither null nor a whole
 * number of at least 0, a `savedAt` that is no time, no `doc`.
 */
export function parseMutation(value: unknown): Parsed<Mutation> {
  const { mutationId, kind, id, base, doc, savedAt } = fieldsOf(value)
  if (!isId(mutationId) || !isKind(kind) || !isId(id)) return failed
  if (!isBase(base) || !isDoc(doc) || !isSavedAt(savedAt)) return failed
  return parsed({ mutationId, kind, id, base, doc, savedAt })
}

/**
 * Why the server rejects a mutation whatever the account holds (rule S13): it did not parse, or its content is too
 * large. Any other mutation is handed back, to be judged by what the account holds.
 */
export function rejectedUnseen(mutation: Parsed<Mutation>): RejectReason | Mutation {
  if (!mutation.ok) return 'invalid'
  const { doc } = mutation.value
  return doc !== null && contentSize(doc) > MAX_CONTENT_BYTES ? 'too-large' : mutation.value
}

/**
 * A push as the server reads it. A mutation that did not parse keeps its place in the list, so that the
 * server can answer it with `rejected` and `invalid` and still apply the others, in order.
 */
export interface ReceivedPush {
  account: string
  mutations: Array<Parsed<Mutation>>
}

/**
 * Reads the body of a push (rule S13). It fails as a whole, which the server answers with `bad-request`,
 * when the body is no object, names no account, has no list of mutations or one of more than
 * `MAX_MUTATIONS_PER_PUSH`, or holds two mutations for one record or two with one mutation id.
 */
export function parsePushBody(body: unknown): Parsed<ReceivedPush> {
  const { account, mutations } = fieldsOf(body)
  if (!isAccount(account) || !Array.isArray(mutations) || mutations.length > MAX_MUTATIONS_PER_PUSH) return failed
  const read = mutations.map((mutation) => parseMutation(mutation))
  return twoShareAName(read) ? failed : parsed({ account, mutations: read })
}

/**
 * Whether two of the mutations are for one record, or carry one mutation id. One that did not parse is
 * for no record and has no id: it is answered on its own.
 */
function twoShareAName(mutations: Array<Parsed<Mutation>>): boolean {
  const read = mutations.flatMap((mutation) => (mutation.ok ? [mutation.value] : []))
  return hasOneTwice(read.map(({ kind, id }) => JSON.stringify([kind, id]))) || hasOneTwice(read.map(({ mutationId }) => mutationId))
}

const hasOneTwice = (names: string[]): boolean => new Set(names).size < names.length

/** A whole number as a query carries it: text of the digits 0 to 9 and nothing else. */
const isDigits = (value: unknown): value is string => typeof value === 'string' && /^[0-9]+$/.test(value)

/**
 * Reads the query of a pull as the server's router hands it over: an object of texts, one per name. It
 * fails, which the server answers with `bad-request`, when `account` is missing, or when `since` is there
 * and is not a whole number of at least 0 written in digits.
 */
export function parsePullQuery(query: unknown): Parsed<PullQuery> {
  const { account, since } = fieldsOf(query)
  if (!isAccount(account)) return failed
  if (since === undefined) return parsed({ account })
  const count = isDigits(since) ? Number(since) : Number.NaN
  return isCount(count) ? parsed({ account, since: count }) : failed
}

export const isRejectReason = (value: unknown): value is RejectReason => REJECT_REASONS.some((reason) => reason === value)

/** Reads every item of a list. It fails when the value is no list or when one item does not parse. */
function parseList<T>(value: unknown, parseItem: (item: unknown) => Parsed<T>): Parsed<T[]> {
  if (!Array.isArray(value)) return failed
  const items: T[] = []
  for (const item of value) {
    const read = parseItem(item)
    if (!read.ok) return failed
    items.push(read.value)
  }
  return parsed(items)
}

/**
 * Reads a record as the account holds it: from an answer, or from where a device stored it. It does not
 * parse without a `doc`: only a `doc` that is there and null says that the record is deleted.
 */
export function parseAccountVersion(value: unknown): Parsed<AccountVersion> {
  const { version, doc, savedAt } = fieldsOf(value)
  if (!isCount(version) || !isDoc(doc) || !isSavedAt(savedAt)) return failed
  return parsed({ version, doc, savedAt })
}

/** Reads what a conflict answer carries. Only a `current` that is there and null says that the account has no trace. */
function parseConflict(current: unknown): Parsed<PushAnswer> {
  if (current === null) return parsed({ status: 'conflict', current })
  const version = parseAccountVersion(current)
  return version.ok ? parsed({ status: 'conflict', current: version.value }) : failed
}

/** Reads the answer to one mutation, and from it only what an answer of its status has. */
function parsePushAnswer(value: unknown): Parsed<PushAnswer> {
  const { status, version, current, reason } = fieldsOf(value)
  if (status === 'ok') return isCount(version) ? parsed({ status, version }) : failed
  if (status === 'conflict') return parseConflict(current)
  if (status === 'rejected') return isRejectReason(reason) ? parsed({ status, reason }) : failed
  return failed
}

/**
 * Reads what a push was answered with, for the app. `sent` is how many mutations the push carried.
 *
 * The body is trusted no more than a request: it can be an old answer out of a cache or a proxy's error
 * page. It fails when it is not `{ answers }`, when one answer does not have the shape, or when there is
 * not one answer for each mutation sent, because then nobody can say which answer is whose.
 */
export function parsePushAnswers(body: unknown, sent: number): Parsed<PushAnswers> {
  const answers = parseList(fieldsOf(body).answers, parsePushAnswer)
  return answers.ok && answers.value.length === sent ? parsed({ answers: answers.value }) : failed
}

function parseChanged(value: unknown): Parsed<ChangedRecord> {
  const { kind, id } = fieldsOf(value)
  const version = parseAccountVersion(value)
  if (!isKind(kind) || !isId(id) || !version.ok) return failed
  return parsed({ kind, id, ...version.value })
}

/** The changed records of one answer: no more than an answer holds, lowest versions first. */
function parseChangedRecords(value: unknown): Parsed<ChangedRecord[]> {
  const records = parseList(value, parseChanged)
  if (!records.ok || records.value.length > MAX_PULL_RECORDS) return failed
  const ascending = records.value.every(({ version }, at, all) => at === 0 || all[at - 1].version <= version)
  return ascending ? records : failed
}

function parseLive(value: unknown): Parsed<LastPull['live'][number]> {
  if (!Array.isArray(value) || value.length !== 2) return failed
  const [kind, id]: unknown[] = value
  return isKind(kind) && isId(id) ? parsed([kind, id]) : failed
}

/**
 * An answer that says there is more, if it is a part. It is none when it names live records, which a device
 * could take for all the account has, or when its cursor is not the version of its last record, which would
 * send the device past a record or round in a circle. So a part always holds a record.
 */
function parsePart(cursor: number, changed: ChangedRecord[], live: Array<[Kind, string]>): Parsed<PullPart> {
  const endsAtItsCursor = changed.at(-1)?.version === cursor
  return live.length === 0 && endsAtItsCursor ? parsed({ more: true, cursor, changed, live: [] }) : failed
}

/**
 * Reads what a pull was answered with, for the app. Like a push's answer it is trusted no more than a
 * request. It fails as a whole when the cursor or one single record does not have the shape: a device that
 * took the rest would store a cursor that is past a record it never got. It also fails when the answer does
 * not say whether there is more: read as the last one, an answer out of an old cache would end a pull that
 * has not got everything.
 */
export function parsePullAnswer(body: unknown): Parsed<PullAnswer> {
  const { cursor, changed, live, more } = fieldsOf(body)
  const records = parseChangedRecords(changed)
  const names = parseList(live, parseLive)
  if (!isCount(cursor) || !records.ok || !names.ok || typeof more !== 'boolean') return failed
  return more ? parsePart(cursor, records.value, names.value) : parsed({ more, cursor, changed: records.value, live: names.value })
}
