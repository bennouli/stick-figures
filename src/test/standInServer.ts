import {
  type Content,
  contentSize,
  ERROR_STATUS,
  type ErrorCode,
  failed,
  isDoc,
  type Kind,
  MAX_ACCOUNT_BYTES,
  MAX_ACCOUNT_ROWS,
  MAX_CONTENT_BYTES,
  MAX_LIVE_RECORDS,
  MAX_MUTATIONS_PER_DAY,
  MAX_PULL_CONTENT_BYTES,
  MAX_PULL_RECORDS,
  MAX_PUSH_BYTES,
  type Mutation,
  type Parsed,
  parsePullQuery,
  parsePushBody,
  type PullAnswer,
  type PullQuery,
  type PushAnswer,
  type PushAnswers,
  type PushBody,
  type RejectReason,
} from '../sync/protocol'
import type { Failure, Reply, SyncRoutes } from '../sync/server'
import { type Answer, type Browser, ROUTES, type SignInServer } from './signIn.contract'
import { standInSignIn } from './standInSignIn'
import type { Answered, SignedInDevice, SyncServer } from './sync.contract'

// The stand-in server: the two sync routes and sign-in in memory, for the app's tests. The sync routes are
// a model of the rules S7 to S14 and S18 in plain TypeScript, with no database and no network; sign-in is
// modelled in `standInSignIn.ts`. Both pass the contract suites that the Worker passes (`sync.contract.ts`,
// `signIn.contract.ts`), so the stand-in cannot drift from the server it stands for.

const DAY = 24 * 60 * 60 * 1000
/** How long the deletion mark of a record and the note of an applied mutation are kept (rule S15). */
const KEPT_FOR = 30 * DAY

/** One record as the account holds it. Its content is kept as the JSON it came as (rule S17). No text: deleted. */
interface Row {
  kind: Kind
  id: string
  version: number
  doc: string | null
  /** How many bytes its content has, as `contentSize` measures them. A deleted one has none. */
  size: number
  savedAt: number
  /** When it was deleted, by the server's clock. A record that is not deleted has none. */
  deletedAt: number | null
}

/** The note that a mutation was applied: to which record, at which version, and when by the server's clock. */
interface Applied {
  kind: Kind
  id: string
  version: number
  appliedAt: number
}

interface Account {
  /** The account's counter. Every push raises it once (rule S11). */
  counter: number
  records: Map<string, Row>
  applied: Map<string, Applied>
  /** How many mutations were applied on the day of the last push, and which day by UTC that was. */
  today: { day: number; applied: number }
}

const nameOf = (kind: Kind, id: string) => `${kind}/${id}`
const contentOf = (doc: string | null): Content | null => (doc === null ? null : JSON.parse(doc))
const isLive = (row: Row | undefined) => row !== undefined && row.doc !== null

/** A value as it arrives after a trip over the network: a copy that shares nothing with the one that was sent. */
const overTheWire = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)))

/** Whether a mutation was made from the record as the account has it: at its base (rule S9), or without one for a record with no content (rule S8). */
const madeFromTheAccountsVersion = ({ base }: Mutation, row: Row | undefined) => (base === null ? !isLive(row) : row?.version === base)

/**
 * Rule S7: what a mutation that was applied before is answered with. A mutation id that was applied to
 * another record is no mutation sent again: no device makes one.
 */
const answeredBefore = (before: Applied, { kind, id }: Mutation): PushAnswer =>
  before.kind === kind && before.id === id ? { status: 'ok', version: before.version } : { status: 'rejected', reason: 'invalid' }

/** The account's version of a record as a conflict carries it. null: the account has no trace of the record. */
const currentOf = (row: Row | undefined) => (row ? { version: row.version, doc: contentOf(row.doc), savedAt: row.savedAt } : null)

/** Rule S13: whether a content would take the account past the bytes it may hold. One that does not grow its record never does. */
function isTooMuchFor(account: Account, doc: Content, row: Row | undefined) {
  const more = contentSize(doc) - (row?.size ?? 0)
  return more > 0 && liveIn(account).reduce((bytes, { size }) => bytes + size, more) > MAX_ACCOUNT_BYTES
}

/** Rule S13: whether the mutation would take the account past the records, the records and deletion marks, or the bytes it may hold. A delete never does. */
function isFullFor(account: Account, { doc }: Mutation, row: Row | undefined) {
  if (doc === null) return false
  if (!isLive(row) && liveIn(account).length >= MAX_LIVE_RECORDS) return true
  return (!row && account.records.size >= MAX_ACCOUNT_ROWS) || isTooMuchFor(account, doc, row)
}

/** What the account holds of a record once a mutation is applied: its content, or for a delete its deletion mark. */
const leftBy = (doc: Content | null, now: number) => (doc === null ? { doc: null, size: 0, deletedAt: now } : { doc: JSON.stringify(doc), size: contentSize(doc), deletedAt: null })

/** Applies a mutation at `version`, and notes that it was applied (rule S7). */
function apply(account: Account, { mutationId, kind, id, doc, savedAt }: Mutation, version: number, now: number) {
  account.today.applied += 1
  account.applied.set(mutationId, { kind, id, version, appliedAt: now })
  account.records.set(nameOf(kind, id), { kind, id, version, savedAt, ...leftBy(doc, now) })
}

/**
 * Judges one mutation against what the account holds, by the rules S7 to S10 in their order and then the
 * limits of rule S13, and applies it at `version` if it is to be applied. A delete of a record that the account
 * has no trace of has nothing to do, and leaves nothing.
 */
function judged(account: Account, mutation: Mutation, version: number, now: number): PushAnswer {
  const before = account.applied.get(mutation.mutationId)
  if (before) return answeredBefore(before, mutation)
  const row = account.records.get(nameOf(mutation.kind, mutation.id))
  if (mutation.doc === null && !row) return { status: 'ok', version }
  if (!madeFromTheAccountsVersion(mutation, row)) return { status: 'conflict', current: currentOf(row) }
  if (isFullFor(account, mutation, row)) return { status: 'rejected', reason: 'account-full' }
  apply(account, mutation, version, now)
  return { status: 'ok', version }
}

const liveIn = (account: Account) => [...account.records.values()].filter(isLive)

/** Why a mutation is rejected whatever the account holds (rule S13): it did not parse, or its content is too large. Any other is handed back. */
function rejectedUnseen(mutation: Parsed<Mutation>): RejectReason | Mutation {
  if (!mutation.ok) return 'invalid'
  const { doc } = mutation.value
  return doc !== null && contentSize(doc) > MAX_CONTENT_BYTES ? 'too-large' : mutation.value
}

/** The push that a body holds. A body that is larger than a push may be holds none: the server does not read it (rule S13). */
const pushIn = (body: unknown) => (isDoc(body) && body !== null && contentSize(body) > MAX_PUSH_BYTES ? failed : parsePushBody(overTheWire(body)))

/** Rule S13: whether the mutations of a push that were not applied before could take the account past those it may have applied in a day. */
const isTooManyFor = ({ applied, today }: Account, mutations: Array<RejectReason | Mutation>) =>
  today.applied + mutations.filter((mutation) => typeof mutation !== 'string' && !applied.has(mutation.mutationId)).length > MAX_MUTATIONS_PER_DAY

/**
 * What a push is answered with, at the server's time `now`. It raises the account's counter once, whether
 * or not it applies anything, as the Worker does. All of it happens in one go: nothing can come between.
 */
function pushed(account: Account, mutations: Array<Parsed<Mutation>>, now: number): Answered<PushAnswers> {
  const sent = mutations.map(rejectedUnseen)
  account.counter += 1
  const day = Math.floor(now / DAY)
  if (day > account.today.day) account.today = { day, applied: 0 }
  if (isTooManyFor(account, sent)) return { ok: false, error: 'too-many' }
  return { ok: true, value: { answers: sent.map((mutation) => (typeof mutation === 'string' ? { status: 'rejected', reason: mutation } : judged(account, mutation, account.counter, now))) } }
}

/**
 * The versions of one answer to a pull, out of all that are left (rule S14): as many whole ones, lowest first, as
 * hold at most 50 records, up to the first that takes their contents to 1 MB or more.
 */
function versionsOfOneAnswer(left: Row[]): Row[][] {
  const taken: Row[][] = []
  let [records, bytes] = [0, 0]
  for (const version of [...new Set(left.map((row) => row.version))].sort((one, other) => one - other)) {
    const rows = left.filter((row) => row.version === version)
    records += rows.length
    if (records > MAX_PULL_RECORDS || bytes >= MAX_PULL_CONTENT_BYTES) break
    bytes += rows.reduce((sum, { size }) => sum + size, 0)
    taken.push(rows)
  }
  return taken
}

/** What a pull is answered with (rule S14): the next records above `since`, whole versions only, and at the end the live ones. */
function pulled(account: Account, since = 0): PullAnswer {
  const left = [...account.records.values()].filter(({ version }) => version > since)
  const rows = versionsOfOneAnswer(left).flat()
  const changed = rows.map(({ kind, id, version, doc, savedAt }) => ({ kind, id, version, doc: contentOf(doc), savedAt }))
  const last = changed.at(-1)
  if (rows.length < left.length && last) return { more: true, cursor: last.version, changed, live: [] }
  if (rows.length < left.length) throw new Error('One version holds more records than an answer does, which no push can write')
  const live = liveIn(account)
    .map(({ kind, id }): [Kind, string] => [kind, id])
    .sort(([kind, id], [otherKind, otherId]) => (nameOf(kind, id) < nameOf(otherKind, otherId) ? -1 : 1))
  return { more: false, cursor: account.counter, changed, live }
}

/** Removes what the server no longer needs as of `now` (rule S15). An account's counter stays (rule S11). */
function cleanedUp(account: Account, now: number) {
  for (const [name, { deletedAt }] of account.records) if (deletedAt !== null && deletedAt < now - KEPT_FOR) account.records.delete(name)
  for (const [id, { appliedAt }] of account.applied) if (appliedAt < now - KEPT_FOR) account.applied.delete(id)
}

/** A browser on the stand-in server: what the contract suite asks of one, and `fetch` as the app calls it. */
export interface StandInBrowser extends Browser {
  /**
   * The browser's `fetch` for the server's routes under `/api/`. It keeps the session cookie the server
   * sets and sends it along, as a browser does for its own origin.
   */
  fetch: typeof fetch
}

/** The stand-in server: what both contract suites need of a server, and what the app's tests need beside. */
export interface StandInServer extends SyncServer, SignInServer {
  browser(): StandInBrowser
  /** The sign-in code that an address was last sent and has not used, or nothing. */
  codeNow(email: string): string | undefined
  /**
   * A browser that is signed in to the account of an address already, as a device is whose user signed in
   * on an earlier visit, and that account. The account is made if the address has none.
   */
  signedIn(email: string): { browser: StandInBrowser; account: { id: string; email: string } }
  /** Another device of an account, as the server knows it: what a test pushes to and pulls from. */
  deviceOf(account: string): SignedInDevice
  /** Ends every session of an account, as when they have run out or the account was deleted elsewhere (rule A8). */
  endSessionsOf(account: string): void
}

const MINUTE = 60 * 1000

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const refused = (error: ErrorCode) => json(ERROR_STATUS[error], { error })
/** What a sync route answered, as a response: its answer, or the error with the status that belongs to it. */
const replied = <T>(answer: Answered<T>) => (answer.ok ? json(200, answer.value) : refused(answer.error))
/** The body of a request as JSON. One that is none is read as nothing. */
const bodyOf = (request: RequestInit | undefined): unknown => {
  try {
    return typeof request?.body === 'string' ? JSON.parse(request.body) : undefined
  } catch {
    return undefined
  }
}

/**
 * The stand-in server: a `SyncServer` and a `SignInServer` as the contract suites need them, and the routes
 * under `/api/` for the app. Its clock stands still until time is let pass. `setUp: false` is a server
 * whose sign-in is not set up: every account route and sync answer 503 (rule S3).
 */
export function standInServer({ startingAt = Date.UTC(2027, 1, 1, 9), setUp = true }: { startingAt?: number; setUp?: boolean } = {}): StandInServer {
  const accounts = new Map<string, Account>()
  let now = startingAt
  let networkAddresses = 0
  let made = 0

  /** A new account, under the next id, for an address. */
  const newUser = (email: string) => {
    // Counted, so that an account which was deleted never shares its id with a later one.
    const id = `account-${++made}`
    accounts.set(id, { counter: 0, records: new Map(), applied: new Map(), today: { day: 0, applied: 0 } })
    return { id, email }
  }
  const signIn = standInSignIn(() => now, newUser, ({ id }) => accounts.delete(id))

  /** The session's user asks for something of the account a request names (rule S18). */
  const asked = <T>(user: string, named: string, answer: (account: Account) => Answered<T>): Answered<T> => {
    const account = accounts.get(user)
    return account && named === user ? overTheWire(answer(account)) : { ok: false, error: 'wrong-account' }
  }

  function signedIn(user: string): SignedInDevice {
    return {
      account: user,
      push: async (body) => {
        const push = pushIn(body)
        return push.ok ? asked(user, push.value.account, (account) => pushed(account, push.value.mutations, now)) : { ok: false, error: 'bad-request' }
      },
      pull: async ({ account, since }) => asked(user, account, (held) => ({ ok: true, value: pulled(held, since) })),
    }
  }

  /** A sync request of a signed-in user, as the route answers it. */
  async function synced(user: string, url: URL, request: RequestInit | undefined): Promise<Response> {
    if (request?.method === 'POST') return replied(await signedIn(user).push(bodyOf(request)))
    const query = parsePullQuery(Object.fromEntries(url.searchParams))
    return query.ok ? replied(await signedIn(user).pull(query.value)) : refused('bad-request')
  }

  function browser(session?: string): StandInBrowser {
    const networkAddress = ++networkAddresses
    /** The browser's cookie: the token of its session, while it has one. */
    let cookie = session

    /** The routes that change whose browser it is, when they answer 200: to the session they give, or to none. */
    const changing: Record<string, (body: unknown) => Answer & { session?: string }> = {
      [ROUTES.enterCode]: (body) => signIn.enterCode(networkAddress, body),
      [ROUTES.signOut]: () => signIn.signOut(cookie),
      [ROUTES.deleteAccount]: (body) => signIn.deleteAccount(cookie, body),
    }

    /** What the account routes answer. Entering the right code sets the cookie, signing out and deleting the account clear it. */
    function account(path: string, body: unknown): Answer | undefined {
      if (path === ROUTES.askForCode) return signIn.askForCode(networkAddress, body)
      if (path === ROUTES.session) return signIn.session(cookie)
      if (!Object.hasOwn(changing, path)) return undefined
      const { session, ...answer } = changing[path](body)
      if (answer.status === 200) cookie = session
      return answer
    }

    const ask: typeof fetch = async (input, request) => {
      const url = new URL(String(input), 'http://stand-in.example')
      if (!setUp) return refused('auth-not-configured')
      const answer = account(url.pathname, bodyOf(request))
      if (answer) return json(answer.status, overTheWire(answer.body))
      if (url.pathname !== ROUTES.sync) return refused('not-found')
      const user = signIn.signedIn(cookie)
      return user ? synced(user.id, url, request) : refused('not-signed-in')
    }
    const answered = async (response: Response): Promise<Answer> => ({ status: response.status, body: await response.json() })
    return {
      fetch: ask,
      post: async (path, body) => answered(await ask(path, { method: 'POST', body: JSON.stringify(body) })),
      get: async (path) => answered(await ask(path)),
    }
  }

  return {
    signInToNewAccount: async () => signedIn(newUser('').id),
    letDaysPass: async (days) => {
      now += days * DAY
      for (const account of accounts.values()) cleanedUp(account, now)
    },
    leaveDeletionMarks: async (named, count) => {
      const account = accounts.get(named)
      if (!account) throw new Error(`There is no account ${named}`)
      account.counter += 1
      for (let at = 0; at < count; at++) {
        const id = `deleted-${account.counter}-${at}`
        account.records.set(nameOf('exercise', id), { kind: 'exercise', id, version: account.counter, savedAt: now, ...leftBy(null, now) })
      }
    },
    browser: () => browser(),
    codeFor: async (email) => {
      const code = signIn.codeFor(email)
      if (code === undefined) throw new Error(`No code was sent to ${email}`)
      return code
    },
    letMinutesPass: async (minutes) => void (now += minutes * MINUTE),
    codeNow: signIn.codeFor,
    signedIn(email) {
      const token = signIn.begin(email)
      const account = signIn.signedIn(token)
      if (!account) throw new Error('The session that was begun is not there')
      return { browser: browser(token), account }
    },
    deviceOf: signedIn,
    endSessionsOf: signIn.endSessionsOf,
  }
}

/** What went over a line: a push or a pull, as it was sent. */
export type Request = { push: PushBody } | { pull: PullQuery }

/**
 * The line between a device and the server, which a test can break: the sync routes of a signed-in device,
 * and what can go wrong on the way (rule Y13).
 */
export interface Line extends SyncRoutes {
  /** Every request that was sent over the line, in order, also those that never arrived. */
  readonly requests: Request[]
  /** From now on no request reaches the server, as without a network. */
  cut(): void
  /** Lets so many more requests through, and is cut after them. */
  cutAfter(requests: number): void
  /** The network is back. */
  mend(): void
  /** The server takes the next request and applies it, and its answer is lost on the way. */
  loseNextAnswer(): void
  /** The next request does not reach the server and comes back with this. */
  answerNext(error: Failure): void
  /** Does this while the next request is on its way: after the server has taken it, and before its answer arrives. */
  whileOnItsWay(what: () => void | Promise<void>): void
}

/** A line to the server for the device `over`, which a test can break. */
export function unreliable(over: SignedInDevice): Line {
  const requests: Request[] = []
  /** How many more requests get through. */
  let left = Number.POSITIVE_INFINITY
  let losing = false
  let instead: Failure | undefined
  let meanwhile: (() => void | Promise<void>) | undefined
  const unanswered: Reply<never> = { ok: false, error: 'no-answer' }

  /** Sends one request over the line: `ask` is what reaches the server, if anything does. */
  async function sent<T>(request: Request, ask: () => Promise<Reply<T>>): Promise<Reply<T>> {
    requests.push(overTheWire(request))
    const [error, lost, during] = [instead, losing, meanwhile]
    if (left <= 0) return unanswered
    left -= 1
    instead = undefined
    if (error) return { ok: false, error }
    losing = false
    meanwhile = undefined
    const answer = await ask()
    await during?.()
    return lost ? unanswered : answer
  }

  return {
    requests,
    push: (body) => sent({ push: body }, () => over.push(body)),
    pull: (query) => sent({ pull: query }, () => over.pull(query)),
    cut: () => void (left = 0),
    cutAfter: (count) => void (left = count),
    mend: () => void (left = Number.POSITIVE_INFINITY),
    loseNextAnswer: () => void (losing = true),
    answerNext: (error) => void (instead = error),
    whileOnItsWay: (what) => void (meanwhile = what),
  }
}
