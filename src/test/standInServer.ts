import {
  type Content,
  contentSize,
  type Kind,
  MAX_CONTENT_BYTES,
  MAX_LIVE_RECORDS,
  MAX_PULL_RECORDS,
  type Mutation,
  type Parsed,
  parsePushBody,
  type PullAnswer,
  type PullQuery,
  type PushAnswer,
  type PushAnswers,
  type PushBody,
} from '../sync/protocol'
import type { Failure, Reply, SyncRoutes } from '../sync/server'
import type { Answered, SignedInDevice, SyncServer } from './sync.contract'

// The stand-in server: the two sync routes in memory, for the app's tests. It is a model of the rules S7 to
// S14 and S18 in plain TypeScript, with no database and no network, and it passes the contract suite that
// the Worker passes (`sync.contract.ts`), so it cannot drift from the server it stands for.

const DAY = 24 * 60 * 60 * 1000
/** How long the mark of a deleted record and the note of an applied mutation are kept (rule S15). */
const KEPT_FOR = 30 * DAY

/** One record as the account holds it. Its content is kept as the JSON it came as (rule S17). No text: deleted. */
interface Row {
  kind: Kind
  id: string
  version: number
  doc: string | null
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

/** Rule S13: whether the mutation would add a live record to an account that holds as many as it may. */
const isFullFor = (account: Account, { doc }: Mutation, row: Row | undefined) => doc !== null && !isLive(row) && liveIn(account).length >= MAX_LIVE_RECORDS

/** What the account holds of a record once a mutation is applied: its content, or for a delete the mark of one. */
const leftBy = (doc: Content | null, now: number) => (doc === null ? { doc: null, deletedAt: now } : { doc: JSON.stringify(doc), deletedAt: null })

/** Applies a mutation at `version`, and notes that it was applied (rule S7). */
function apply(account: Account, { mutationId, kind, id, doc, savedAt }: Mutation, version: number, now: number) {
  account.applied.set(mutationId, { kind, id, version, appliedAt: now })
  account.records.set(nameOf(kind, id), { kind, id, version, savedAt, ...leftBy(doc, now) })
}

/**
 * Judges one mutation against what the account holds, by the rules S7 to S10 in their order and then the
 * limit of rule S13, and applies it at `version` if it is to be applied.
 */
function judged(account: Account, mutation: Mutation, version: number, now: number): PushAnswer {
  const before = account.applied.get(mutation.mutationId)
  if (before) return answeredBefore(before, mutation)
  const row = account.records.get(nameOf(mutation.kind, mutation.id))
  if (!madeFromTheAccountsVersion(mutation, row)) return { status: 'conflict', current: currentOf(row) }
  if (isFullFor(account, mutation, row)) return { status: 'rejected', reason: 'account-full' }
  apply(account, mutation, version, now)
  return { status: 'ok', version }
}

const liveIn = (account: Account) => [...account.records.values()].filter(isLive)

/**
 * What one mutation of a push is answered with. One that did not parse, or whose content is too large, is
 * rejected whatever the account holds (rule S13); any other is judged by what the account holds.
 */
function answered(account: Account, mutation: Parsed<Mutation>, now: number): PushAnswer {
  if (!mutation.ok) return { status: 'rejected', reason: 'invalid' }
  const { doc } = mutation.value
  if (doc !== null && contentSize(doc) > MAX_CONTENT_BYTES) return { status: 'rejected', reason: 'too-large' }
  return judged(account, mutation.value, account.counter, now)
}

/**
 * What a push is answered with, at the server's time `now`. It raises the account's counter once, whether
 * or not it applies anything, as the Worker does. All of it happens in one go: nothing can come between.
 */
function pushed(account: Account, mutations: Array<Parsed<Mutation>>, now: number): PushAnswers {
  account.counter += 1
  return { answers: mutations.map((mutation) => answered(account, mutation, now)) }
}

/** What a pull is answered with (rule S14): the next records above `since`, whole versions only, and at the end the live ones. */
function pulled(account: Account, since = 0): PullAnswer {
  const next = [...account.records.values()].filter(({ version }) => version > since).sort((one, other) => one.version - other.version)
  const beyond = next.at(MAX_PULL_RECORDS)
  const rows = beyond ? next.filter(({ version }) => version < beyond.version) : next
  const changed = rows.map(({ kind, id, version, doc, savedAt }) => ({ kind, id, version, doc: contentOf(doc), savedAt }))
  const last = changed.at(-1)
  if (beyond && last) return { more: true, cursor: last.version, changed, live: [] }
  if (beyond) throw new Error('One version holds more records than an answer does, which no push can write')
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

/** The stand-in server: a `SyncServer` as the contract suite needs it. Its clock stands still until days are let pass. */
export function standInServer(startingAt: number = Date.UTC(2027, 1, 1, 9)): SyncServer {
  const accounts = new Map<string, Account>()
  let now = startingAt

  /** The session's user asks for something of the account a request names (rule S18). */
  const asked = <T>(user: string, named: string, answer: (account: Account) => T): Answered<T> => {
    const account = accounts.get(user)
    return account && named === user ? { ok: true, value: overTheWire(answer(account)) } : { ok: false, error: 'wrong-account' }
  }

  function signedIn(user: string): SignedInDevice {
    return {
      account: user,
      push: async (body) => {
        const push = parsePushBody(overTheWire(body))
        return push.ok ? asked(user, push.value.account, (account) => pushed(account, push.value.mutations, now)) : { ok: false, error: 'bad-request' }
      },
      pull: async ({ account, since }) => asked(user, account, (held) => pulled(held, since)),
    }
  }

  return {
    signInToNewAccount: async () => {
      const user = `account-${accounts.size + 1}`
      accounts.set(user, { counter: 0, records: new Map(), applied: new Map() })
      return signedIn(user)
    },
    letDaysPass: async (days) => {
      now += days * DAY
      for (const account of accounts.values()) cleanedUp(account, now)
    },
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
