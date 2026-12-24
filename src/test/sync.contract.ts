import { describe, expect, it } from 'vitest'
import {
  type ChangedRecord,
  type Content,
  contentSize,
  type ErrorCode,
  type Kind,
  type LastPull,
  MAX_ACCOUNT_BYTES,
  MAX_ACCOUNT_ROWS,
  MAX_CONTENT_BYTES,
  MAX_ID_LENGTH,
  MAX_LIVE_RECORDS,
  MAX_MUTATIONS_PER_DAY,
  MAX_MUTATIONS_PER_PUSH,
  MAX_PULL_RECORDS,
  MAX_PUSH_CONTENT_BYTES,
  type Mutation,
  type PullAnswer,
  type PullPart,
  type PullQuery,
  type PushAnswer,
  type PushAnswers,
} from '../sync/protocol'

/**
 * What a sync server has to do, whoever plays it: the Worker, or the stand-in that the app's tests sync
 * against. Each of them runs this one suite, so the stand-in cannot drift from the server it stands for.
 *
 * Two test projects import this module: the Worker's (no DOM) and the app's (no Workers runtime). It is
 * plain TypeScript on Vitest and the protocol module, and it knows nothing of HTTP or of a database.
 */

/** What a sync request was answered with: what its route answers, or the code of an error. */
export type Answered<T> = { ok: true; value: T } | { ok: false; error: ErrorCode }

/** A device that is signed in to an account: one side of the conversation with a sync server. */
export interface SignedInDevice {
  /** The id of the account the device is signed in to. Every sync request has to name it (rule S18). */
  account: string
  /** Sends a push. `body` is anything a device might send as JSON; a well-formed one is a `PushBody`. */
  push(body: unknown): Promise<Answered<PushAnswers>>
  /** Sends a pull. */
  pull(query: PullQuery): Promise<Answered<PullAnswer>>
}

/** A sync server as this suite needs it. */
export interface SyncServer {
  /** Signs a device in to an account that nothing was pushed to. Asked again, it is another account. */
  signInToNewAccount(): Promise<SignedInDevice>
  /** Lets so many days pass on the server's clock. Its daily cleanup (rule S15) has run when this returns. */
  letDaysPass(days: number): Promise<void>
  /**
   * Leaves the account with so many more deletion marks, of records that were deleted just now, as so many
   * creates and deletes would. That many would take days of pushes: an account has a limit for a day.
   */
  leaveDeletionMarks(account: string, count: number): Promise<void>
}

// What follows up to `syncContract` is how the suite speaks as a device. It is exported for the tests of one
// server that go beyond the contract.

let made = 0

/** A mutation as a device makes it: with an id of its own, and saved at a time of its own. */
function mutation(change: Pick<Mutation, 'kind' | 'id' | 'base' | 'doc'>): Mutation {
  made += 1
  return { mutationId: `mutation-${made}`, savedAt: 1_800_000_000_000 + made, ...change }
}

/** A save of a record that the account never had, as far as the device knows. */
export const create = (kind: Kind, id: string, doc: Content) => mutation({ kind, id, base: null, doc })

/** A save of a record, made from the version the device has of it. */
export const edit = (kind: Kind, id: string, base: number, doc: Content) => mutation({ kind, id, base, doc })

/** A delete of a record, made from the version the device has of it. */
export const deletion = (kind: Kind, id: string, base: number) => mutation({ kind, id, base, doc: null })

/** A content that no other record of the suite has. */
export const paradiddle = (title = 'Paradiddle'): Content => ({ exercise: { title, tempo: { start: 80 + made } } })

/** The record that a mutation leaves in the account when it is applied at a version. */
export const leftBy = ({ kind, id, doc, savedAt }: Mutation, version: number) => ({ kind, id, version, doc, savedAt })

/** A push as the account's own device sends it, and its answers. It fails the test if the server refuses. */
export async function push(device: SignedInDevice, mutations: unknown[]): Promise<PushAnswer[]> {
  const answered = await device.push({ account: device.account, mutations })
  if (!answered.ok) throw new Error(`The push was answered ${answered.error}`)
  return answered.value.answers
}

/** The version that a mutation produced. It fails the test if the mutation was not answered `ok`. */
export function versionIn(answer: PushAnswer): number {
  if (answer.status !== 'ok') throw new Error(`The mutation was answered ${JSON.stringify(answer)}`)
  return answer.version
}

/** Creates an exercise in the account. Gives the mutation that did it and the version it produced. */
async function createdIn(device: SignedInDevice, id = 'paradiddle') {
  const made = create('exercise', id, paradiddle())
  const [answer] = await push(device, [made])
  return { made, version: versionIn(answer) }
}

/**
 * Checks rule S12 on the answers to two mutations for one record that were sent at once: one was applied, and
 * the other is a conflict that carries what the first one wrote. Gives the record that is now the account's.
 */
function theOneApplied(sent: Mutation[], answers: PushAnswer[]) {
  const applied = answers.flatMap((answer, at) => (answer.status === 'ok' ? [leftBy(sent[at], answer.version)] : []))
  expect(applied).toHaveLength(1)
  const [{ version, doc, savedAt }] = applied
  expect(answers.filter((answer) => answer.status !== 'ok')).toEqual([{ status: 'conflict', current: { version, doc, savedAt } }])
  return applied[0]
}

const byName = ([kind, id]: [Kind, string], [otherKind, otherId]: [Kind, string]) => `${kind} ${id}`.localeCompare(`${otherKind} ${otherId}`)

/**
 * One answer to a pull as the account's own device sends it, as the server gave it: a part while there is
 * more, or the last answer. It fails the test if the server refuses.
 */
export async function pullAnswer(device: SignedInDevice, since?: number): Promise<PullAnswer> {
  const answered = await device.pull({ account: device.account, since })
  if (!answered.ok) throw new Error(`The pull was answered ${answered.error}`)
  return answered.value
}

/** Records sorted by kind and id, for comparing where the server owes no order: within one version. */
export const byRecord = (records: ChangedRecord[]) => records.toSorted((one, other) => byName([one.kind, one.id], [other.kind, other.id]))

/**
 * Every answer of a pull that is followed to its end, as a device follows it (rule Y11): from each part's
 * cursor again, until an answer says that there is no more. The answers are as the server gave them.
 *
 * A part whose cursor is not above where its pull started fails the test: a device would pull it for ever.
 */
export async function pullParts(device: SignedInDevice, since?: number): Promise<{ parts: PullPart[]; last: LastPull }> {
  const parts: PullPart[] = []
  for (let from = since; ; ) {
    const answer = await pullAnswer(device, from)
    if (!answer.more) return { parts, last: answer }
    if (answer.cursor <= (from ?? 0)) throw new Error(`A part of a pull from ${from ?? 0} has the cursor ${answer.cursor}: the pull does not get on`)
    parts.push(answer)
    from = answer.cursor
  }
}

/** What a device has when it has pulled until there was no more. */
export interface Pulled {
  /** The cursor of the last answer: the account's counter. */
  cursor: number
  /** The changed records of every answer, sorted by kind and id. */
  changed: ChangedRecord[]
  /** The live records that the last answer named, sorted by kind and id. */
  live: Array<[Kind, string]>
}

/**
 * Everything that changed in the account since `since`, however many answers it takes (`pullParts`), and
 * what the last of them says of the account: its counter and its live records.
 *
 * The records and the names come sorted by kind and id, for comparing. The order that the server owes,
 * lowest versions first, is in its answers: `pullAnswer` and `pullParts`.
 */
export async function pull(device: SignedInDevice, since?: number): Promise<Pulled> {
  const { parts, last } = await pullParts(device, since)
  return { cursor: last.cursor, changed: byRecord([...parts, last].flatMap((answer) => answer.changed)), live: last.live.toSorted(byName) }
}

/**
 * Checks rule S14 on a pull that was sent while a push wrote records at one version: the pull holds all of
 * them, changed and live, or none of them, and if none its cursor is below their version.
 */
export function expectWhollyInOrAfter(snapshot: Pulled, pushed: Mutation[], version: number): void {
  const names = pushed.map(({ id }) => id)
  const expected = snapshot.cursor >= version ? pushed.map((mutation) => leftBy(mutation, version)) : []
  expect(snapshot.changed.filter(({ id }) => names.includes(id))).toEqual(expected)
  expect(snapshot.live.filter(([, id]) => names.includes(id))).toEqual(expected.map(({ kind, id }) => [kind, id]))
}

/** A content that is exactly so many bytes large: a text of one character, which may take more than a byte. */
function contentOf(bytes: number, character: string): string {
  const [quotes, bytesEach] = [2, contentSize(character) - 2]
  return character.repeat((bytes - quotes) / bytesEach)
}

/** A content as large as one may be. An account at its limit of contents holds 40 of them and nothing else. */
const LARGEST = contentOf(MAX_CONTENT_BYTES, 'x')
const A_FULL_ACCOUNT = MAX_ACCOUNT_BYTES / MAX_CONTENT_BYTES
const A_FULL_PUSH = MAX_PUSH_CONTENT_BYTES / MAX_CONTENT_BYTES

/** Creates so many exercises whose contents are as large as one may be. Gives the version of each by its id. */
async function filledWithLargest(device: SignedInDevice, count: number) {
  const held = new Map<string, number>()
  for (let from = 0; from < count; from += A_FULL_PUSH) {
    const creates = exercises(Math.min(A_FULL_PUSH, count - from), from).map((id) => create('exercise', id, LARGEST))
    const answers = await push(device, creates)
    creates.forEach(({ id }, at) => held.set(id, versionIn(answers[at])))
  }
  return held
}

/** What each answer says: `ok`, `conflict`, or the reason of a rejected one. */
const said = (answers: PushAnswer[]) => answers.map((answer) => (answer.status === 'rejected' ? answer.reason : answer.status))

/** The ids of so many exercises, each a different one. */
export const exercises = (count: number, from = 0) => Array.from({ length: count }, (_, at) => `exercise-${String(from + at).padStart(4, '0')}`)

/**
 * Fills the account with so many exercises, as many a push as a push may hold. Gives the mutation that made
 * each and the version it produced, by the exercise's id.
 */
export async function filled(device: SignedInDevice, count: number) {
  const held = new Map<string, { made: Mutation; version: number }>()
  for (let from = 0; from < count; from += MAX_MUTATIONS_PER_PUSH) {
    const creates = exercises(Math.min(MAX_MUTATIONS_PER_PUSH, count - from), from).map((id) => create('exercise', id, { exercise: { title: id } }))
    const answers = await push(device, creates)
    creates.forEach((made, at) => held.set(made.id, { made, version: versionIn(answers[at]) }))
  }
  return held
}

/** Creates so many exercises by one push, so at one version. Gives the record that each leaves, in the order of their ids. */
async function pushedTogether(device: SignedInDevice, ids: string[]): Promise<ChangedRecord[]> {
  const creates = ids.map((id) => create('exercise', id, { exercise: { title: id } }))
  const version = versionIn((await push(device, creates))[0])
  return creates.map((made) => leftBy(made, version))
}

/** Has so many mutations applied in the account: 50 exercises are created, and saved again and again. Gives the last push, and its answers. */
async function applied(device: SignedInDevice, count: number) {
  const versions = new Map<string, number>()
  let last: { sent: Mutation[]; answers: PushAnswer[] } = { sent: [], answers: [] }
  for (let from = 0; from < count; from += MAX_MUTATIONS_PER_PUSH) {
    const sent = exercises(Math.min(MAX_MUTATIONS_PER_PUSH, count - from)).map((id) => mutation({ kind: 'exercise', id, base: versions.get(id) ?? null, doc: from }))
    last = { sent, answers: await push(device, sent) }
    sent.forEach(({ id }, at) => versions.set(id, versionIn(last.answers[at])))
  }
  return last
}

/** Registers the suite's tests against a server. `connect` is asked once for each test. */
export function syncContract(connect: () => SyncServer | Promise<SyncServer>): void {
  describe('a push', () => {
    it('S7: a mutation that is sent again is answered with the version it produced, and nothing changes', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { made, version } = await createdIn(device)

      expect(await push(device, [made])).toEqual([{ status: 'ok', version }])

      const now = await pull(device)
      expect([now.changed, now.live]).toEqual([[leftBy(made, version)], [['exercise', 'paradiddle']]])
    })

    it('S7: a mutation that is sent again gets the version it produced also when the record has been changed since', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { made, version: first } = await createdIn(device)
      const saved = edit('exercise', 'paradiddle', first, paradiddle('Paradiddle, faster'))
      const second = versionIn((await push(device, [saved]))[0])

      expect(await push(device, [made])).toEqual([{ status: 'ok', version: first }])

      expect((await pull(device)).changed).toEqual([leftBy(saved, second)])
    })

    it('S7: a create that is sent again does not bring the record back when it has been deleted since', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { made, version: first } = await createdIn(device)
      const gone = deletion('exercise', 'paradiddle', first)
      const second = versionIn((await push(device, [gone]))[0])

      expect(await push(device, [made])).toEqual([{ status: 'ok', version: first }])

      const now = await pull(device)
      expect([now.changed, now.live]).toEqual([[leftBy(gone, second)], []])
    })

    it('S7: a mutation that is sent again beside new ones is answered as before, and the new ones are applied', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { made, version: first } = await createdIn(device)
      const flam = create('exercise', 'flam', paradiddle('Flam'))

      const answers = await push(device, [made, flam])

      expect(answers).toEqual([
        { status: 'ok', version: first },
        { status: 'ok', version: expect.any(Number) },
      ])
      const second = versionIn(answers[1])
      expect(second).toBeGreaterThan(first)
      expect((await pull(device)).changed).toEqual([leftBy(flam, second), leftBy(made, first)])
    })

    it('S7: a mutation that is sent twice at once is applied once, and both are answered with its one version', async () => {
      const device = await (await connect()).signInToNewAccount()
      const made = create('exercise', 'paradiddle', paradiddle())

      const [[one], [other]] = await Promise.all([push(device, [made]), push(device, [made])])

      const version = versionIn(one)
      expect(other).toEqual({ status: 'ok', version })
      expect((await pull(device)).changed).toEqual([leftBy(made, version)])
    })

    it('S7: a mutation that is sent again 29 days later is still answered with the version it produced', async () => {
      const server = await connect()
      const device = await server.signInToNewAccount()
      const { made, version } = await createdIn(device)

      await server.letDaysPass(29)

      expect(await push(device, [made])).toEqual([{ status: 'ok', version }])
    })

    it('S10: a mutation that is sent again after 31 days, when the server has forgotten it, is a conflict that carries what it wrote itself', async () => {
      const server = await connect()
      const device = await server.signInToNewAccount()
      const { made, version } = await createdIn(device)

      await server.letDaysPass(31)

      expect(await push(device, [made])).toEqual([{ status: 'conflict', current: { version, doc: made.doc, savedAt: made.savedAt } }])
    })

    it('S8: a mutation without a base for a record the account never had creates the record', async () => {
      const device = await (await connect()).signInToNewAccount()
      const made = create('exercise', 'paradiddle', paradiddle())

      const [answer] = await push(device, [made])

      expect(answer).toEqual({ status: 'ok', version: expect.any(Number) })
      const version = versionIn(answer)
      expect(await pull(device)).toEqual({ cursor: version, changed: [leftBy(made, version)], live: [['exercise', 'paradiddle']] })
    })

    it('S8: a routine and its Keep running share an id and are two records: each is created, and saving one leaves the other', async () => {
      const device = await (await connect()).signInToNewAccount()
      const routine = create('routine', 'warm-up', { id: 'warm-up', name: 'Warm-up', items: [] })
      const keepRunning = create('routine-prefs', 'warm-up', { keepRunning: true })
      const first = versionIn((await push(device, [routine]))[0])
      const second = versionIn((await push(device, [keepRunning]))[0])
      const renamed = edit('routine', 'warm-up', first, { id: 'warm-up', name: 'Warm-up, slower', items: [] })

      const third = versionIn((await push(device, [renamed]))[0])

      expect(await pull(device)).toEqual({
        cursor: third,
        changed: [leftBy(renamed, third), leftBy(keepRunning, second)],
        live: [
          ['routine', 'warm-up'],
          ['routine-prefs', 'warm-up'],
        ],
      })
    })

    it('S8: a mutation without a base for a record that was deleted creates the record again', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { version: first } = await createdIn(device)
      const second = versionIn((await push(device, [deletion('exercise', 'paradiddle', first)]))[0])
      const again = create('exercise', 'paradiddle', paradiddle('Paradiddle, once more'))

      const [answer] = await push(device, [again])

      const version = versionIn(answer)
      expect(version).toBeGreaterThan(second)
      expect(await pull(device)).toEqual({ cursor: version, changed: [leftBy(again, version)], live: [['exercise', 'paradiddle']] })
    })

    it('S8: a mutation without a base creates a deleted record again also once the cleanup has removed every trace of it', async () => {
      const server = await connect()
      const device = await server.signInToNewAccount()
      const { version: first } = await createdIn(device)
      const second = versionIn((await push(device, [deletion('exercise', 'paradiddle', first)]))[0])
      await server.letDaysPass(31)
      const again = create('exercise', 'paradiddle', paradiddle('Paradiddle, once more'))

      const [answer] = await push(device, [again])

      const version = versionIn(answer)
      expect(version).toBeGreaterThan(second)
      expect(await pull(device)).toEqual({ cursor: version, changed: [leftBy(again, version)], live: [['exercise', 'paradiddle']] })
    })

    it('S9: a mutation whose base is the record’s version replaces the record', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { version: first } = await createdIn(device)
      const saved = edit('exercise', 'paradiddle', first, paradiddle('Paradiddle, faster'))

      const [answer] = await push(device, [saved])

      const version = versionIn(answer)
      expect(version).toBeGreaterThan(first)
      expect(await pull(device)).toEqual({ cursor: version, changed: [leftBy(saved, version)], live: [['exercise', 'paradiddle']] })
    })

    it('S9: a mutation without content whose base is the record’s version deletes the record, and a pull returns it as deleted', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { version: first } = await createdIn(device)
      const gone = deletion('exercise', 'paradiddle', first)

      const [answer] = await push(device, [gone])

      const version = versionIn(answer)
      expect(version).toBeGreaterThan(first)
      expect(await pull(device)).toEqual({ cursor: version, changed: [{ ...leftBy(gone, version), doc: null }], live: [] })
    })

    it.each([
      ['a save made from an older version', (first: number) => edit('exercise', 'paradiddle', first, paradiddle('Mine'))],
      ['a delete made from an older version', (first: number) => deletion('exercise', 'paradiddle', first)],
      ['a save made from a version the record never had', (first: number) => edit('exercise', 'paradiddle', first + 100, paradiddle('Mine'))],
      ['a save without a base for a record the account has', () => create('exercise', 'paradiddle', paradiddle('Mine'))],
    ])('S10: %s is a conflict that carries the account’s version, and changes nothing', async (_, late) => {
      const device = await (await connect()).signInToNewAccount()
      const { version: first } = await createdIn(device)
      const theirs = edit('exercise', 'paradiddle', first, paradiddle('Theirs'))
      const second = versionIn((await push(device, [theirs]))[0])

      const [answer] = await push(device, [late(first)])

      expect(answer).toEqual({ status: 'conflict', current: { version: second, doc: theirs.doc, savedAt: theirs.savedAt } })
      const now = await pull(device)
      expect([now.changed, now.live]).toEqual([[leftBy(theirs, second)], [['exercise', 'paradiddle']]])
    })

    it('S10: a mutation made from a version of a record that has been deleted since is a conflict that carries the deleted record', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { version: first } = await createdIn(device)
      const gone = deletion('exercise', 'paradiddle', first)
      const second = versionIn((await push(device, [gone]))[0])

      const [answer] = await push(device, [edit('exercise', 'paradiddle', first, paradiddle('Mine'))])

      expect(answer).toEqual({ status: 'conflict', current: { version: second, doc: null, savedAt: gone.savedAt } })
      expect((await pull(device)).live).toEqual([])
    })

    it('S9: a deleted record is returned as deleted for 30 days, and by no pull once the cleanup has removed it', async () => {
      const server = await connect()
      const device = await server.signInToNewAccount()
      const { version: first } = await createdIn(device)
      const gone = deletion('exercise', 'paradiddle', first)
      const second = versionIn((await push(device, [gone]))[0])

      await server.letDaysPass(29)
      expect((await pull(device)).changed).toEqual([leftBy(gone, second)])

      await server.letDaysPass(2)
      expect(await pull(device)).toMatchObject({ changed: [], live: [] })
    })

    it('S10: a mutation made from a version of a record that the cleanup has removed every trace of is a conflict that carries null', async () => {
      const server = await connect()
      const device = await server.signInToNewAccount()
      const { version: first } = await createdIn(device)
      await push(device, [deletion('exercise', 'paradiddle', first)])
      await server.letDaysPass(31)

      const [answer] = await push(device, [edit('exercise', 'paradiddle', first, paradiddle('Mine'))])

      expect(answer).toEqual({ status: 'conflict', current: null })
    })

    it('S10: a save made from a version of a record the account has no trace of is a conflict that carries null', async () => {
      const device = await (await connect()).signInToNewAccount()

      const [answer] = await push(device, [edit('exercise', 'paradiddle', 3, paradiddle('Mine'))])

      expect(answer).toEqual({ status: 'conflict', current: null })
      const now = await pull(device)
      expect([now.changed, now.live]).toEqual([[], []])
    })

    it('S11: every record that a push writes gets one version, and the next push writes at a higher one', async () => {
      const device = await (await connect()).signInToNewAccount()
      const three = ['paradiddle', 'flam', 'drag'].map((id) => create('exercise', id, paradiddle(id)))

      const versions = (await push(device, three)).map(versionIn)
      const { version: next } = await createdIn(device, 'ruff')

      expect(versions).toEqual([versions[0], versions[0], versions[0]])
      expect(next).toBeGreaterThan(versions[0])
    })

    it('S11: a record that is written after a pull gets a version above that pull’s cursor, whatever was pushed in between', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { made, version: first } = await createdIn(device)
      await push(device, [made])
      await push(device, [edit('exercise', 'paradiddle', first + 100, paradiddle('From nowhere'))])
      const { cursor } = await pull(device)

      const { made: flam, version } = await createdIn(device, 'flam')

      expect(cursor).toBeGreaterThanOrEqual(first)
      expect(version).toBeGreaterThan(cursor)
      expect((await pull(device, cursor)).changed).toEqual([leftBy(flam, version)])
    })

    it('S11: a version is not used twice, also not once the cleanup has removed every record the account had', async () => {
      const server = await connect()
      const device = await server.signInToNewAccount()
      const { version: first } = await createdIn(device)
      const second = versionIn((await push(device, [deletion('exercise', 'paradiddle', first)]))[0])

      await server.letDaysPass(31)

      const emptied = await pull(device)
      expect(emptied).toMatchObject({ changed: [], live: [] })
      expect(emptied.cursor).toBeGreaterThanOrEqual(second)
      const { version } = await createdIn(device, 'flam')
      expect(version).toBeGreaterThan(emptied.cursor)
    })

    it.each([
      ['two saves made from the same version', (base: number) => [edit('exercise', 'paradiddle', base, paradiddle('Mine')), edit('exercise', 'paradiddle', base, paradiddle('Theirs'))]],
      ['a save and a delete made from the same version', (base: number) => [edit('exercise', 'paradiddle', base, paradiddle('Mine')), deletion('exercise', 'paradiddle', base)]],
    ])('S12: of %s and sent at once, one is applied and the other is a conflict that carries it', async (_, both) => {
      const device = await (await connect()).signInToNewAccount()
      const { version: base } = await createdIn(device)
      const [mine, theirs] = both(base)

      const answers = (await Promise.all([push(device, [mine]), push(device, [theirs])])).flat()

      const applied = theOneApplied([mine, theirs], answers)
      expect((await pull(device)).changed).toEqual([applied])
    })

    it('S12: of two creates of one record that are sent at once, one is applied and the other is a conflict that carries it', async () => {
      const device = await (await connect()).signInToNewAccount()
      const [mine, theirs] = [create('exercise', 'paradiddle', paradiddle('Mine')), create('exercise', 'paradiddle', paradiddle('Theirs'))]

      const answers = (await Promise.all([push(device, [mine]), push(device, [theirs])])).flat()

      const applied = theOneApplied([mine, theirs], answers)
      expect((await pull(device)).changed).toEqual([applied])
    })

    it.each([
      ['of an unknown kind', { kind: 'recording' }],
      ['whose id is longer than 128 characters', { id: 'x'.repeat(MAX_ID_LENGTH + 1) }],
      ['whose id is empty', { id: '' }],
      ['whose base is no whole number', { base: 1.5 }],
      ['with neither content nor null in its place', { doc: undefined }],
      ['whose id ends in half a character', { id: 'drag\ud83e' }],
      ['whose mutation id is half a character', { mutationId: '\udd41' }],
    ])('S13: a mutation %s is rejected as invalid, and the others of its push are applied', async (_, wrong) => {
      const device = await (await connect()).signInToNewAccount()
      const [first, last] = [create('exercise', 'paradiddle', paradiddle()), create('exercise', 'flam', paradiddle('Flam'))]

      const answers = await push(device, [first, { ...create('exercise', 'drag', paradiddle('Drag')), ...wrong }, last])

      const version = versionIn(answers[0])
      expect(answers).toEqual([{ status: 'ok', version }, { status: 'rejected', reason: 'invalid' }, { status: 'ok', version }])
      expect((await pull(device)).changed).toEqual([leftBy(last, version), leftBy(first, version)])
    })

    it.each([
      ['mutation ids', { mutationId: '\ud83e' }, { mutationId: '\udd41' }],
      ['record ids', { id: 'drag\ud83e' }, { id: 'drag\udd41' }],
    ])('S13: a delete and a create whose %s differ only in half a character are both rejected as invalid, and nothing is written', async (_, one, other) => {
      const device = await (await connect()).signInToNewAccount()
      const gone = { ...create('exercise', 'drag', paradiddle()), doc: null, ...one }
      const made = { ...create('exercise', 'flam', paradiddle('Flam')), ...other }

      const answers = await push(device, [gone, made])

      expect(answers).toEqual([
        { status: 'rejected', reason: 'invalid' },
        { status: 'rejected', reason: 'invalid' },
      ])
      expect(await pull(device)).toMatchObject({ changed: [], live: [] })
    })

    it.each([
      ['in characters of one byte', 'x'],
      ['in characters of two bytes', 'é'],
    ])('S13: a content of 256 KB %s is taken, and one of a byte more is rejected as too-large while the others of its push are applied', async (_, character) => {
      const device = await (await connect()).signInToNewAccount()
      const [largest, larger] = [contentOf(MAX_CONTENT_BYTES, character), `${contentOf(MAX_CONTENT_BYTES, character)}x`]
      expect([largest, larger].map(contentSize)).toEqual([MAX_CONTENT_BYTES, MAX_CONTENT_BYTES + 1])
      const [fits, tooLarge, small] = [create('exercise', 'fits', largest), create('exercise', 'too-large', larger), create('exercise', 'small', paradiddle())]

      const answers = await push(device, [tooLarge, fits, small])

      const version = versionIn(answers[1])
      expect(answers).toEqual([{ status: 'rejected', reason: 'too-large' }, { status: 'ok', version }, { status: 'ok', version }])
      expect((await pull(device)).changed).toEqual([leftBy(fits, version), leftBy(small, version)])
    })

    it('S13: the record that would be the account’s 2,001st is rejected as account-full, and the others of its push are applied', async () => {
      const device = await (await connect()).signInToNewAccount()
      const held = await filled(device, MAX_LIVE_RECORDS)
      const [first, second] = exercises(2).map((id) => ({ id, base: held.get(id)?.version ?? Number.NaN }))
      const saved = edit('exercise', first.id, first.base, paradiddle('Saved again'))
      const gone = deletion('exercise', second.id, second.base)

      const answers = await push(device, [saved, create('exercise', 'one-too-many', paradiddle()), gone])

      const version = versionIn(answers[0])
      expect(answers).toEqual([{ status: 'ok', version }, { status: 'rejected', reason: 'account-full' }, { status: 'ok', version }])
      const now = await pull(device, version - 1)
      expect(now.changed).toEqual([leftBy(saved, version), leftBy(gone, version)])
      expect(now.live).toHaveLength(MAX_LIVE_RECORDS - 1)
      expect(now.live).not.toContainEqual(['exercise', 'one-too-many'])
    })

    it('S13: a deleted record is not counted among the 2,000, and one that is brought back is', async () => {
      const device = await (await connect()).signInToNewAccount()
      const held = await filled(device, MAX_LIVE_RECORDS)
      const [deleted] = exercises(1)
      await push(device, [deletion('exercise', deleted, held.get(deleted)?.version ?? Number.NaN)])

      const answers = await push(device, [create('exercise', 'in-its-place', paradiddle()), create('exercise', deleted, paradiddle('Back again'))])

      expect(answers).toEqual([
        { status: 'ok', version: expect.any(Number) },
        { status: 'rejected', reason: 'account-full' },
      ])
      const { live } = await pull(device, versionIn(answers[0]))
      expect(live).toHaveLength(MAX_LIVE_RECORDS)
      expect(live).not.toContainEqual(['exercise', deleted])
    })

    it('S7: a create that is sent again to an account that is full by now is still answered with the version it produced', async () => {
      const device = await (await connect()).signInToNewAccount()
      const held = await filled(device, MAX_LIVE_RECORDS)
      const [{ made, version }] = [...held.values()]

      expect(await push(device, [made])).toEqual([{ status: 'ok', version }])
    })

    it('S13: of two creates that are sent at once to an account with room for one, one is applied and the other is rejected as account-full', async () => {
      const device = await (await connect()).signInToNewAccount()
      await filled(device, MAX_LIVE_RECORDS - 1)

      const answers = (await Promise.all(['mine', 'theirs'].map((id) => push(device, [create('exercise', id, paradiddle(id))])))).flat()

      expect(answers.map((answer) => (answer.status === 'rejected' ? answer.reason : answer.status)).toSorted()).toEqual(['account-full', 'ok'])
      expect((await pull(device, 0)).live).toHaveLength(MAX_LIVE_RECORDS)
    })

    it('S13: an account may hold 10 MB of contents: a create that would take it past them is rejected as account-full, and a save that does not grow it and a delete are applied', async () => {
      const device = await (await connect()).signInToNewAccount()
      const held = await filledWithLargest(device, A_FULL_ACCOUNT)
      const [first, second] = exercises(2)

      const answers = await push(device, [
        create('exercise', 'one-too-many', 0),
        edit('exercise', first, held.get(first) ?? Number.NaN, contentOf(MAX_CONTENT_BYTES, 'é')),
        deletion('exercise', second, held.get(second) ?? Number.NaN),
        create('exercise', 'in-its-place', LARGEST),
        create('exercise', 'one-too-many-again', 0),
      ])

      expect(said(answers)).toEqual(['account-full', 'ok', 'ok', 'ok', 'account-full'])
      const { live } = await pull(device, versionIn(answers[1]))
      expect(live).toHaveLength(A_FULL_ACCOUNT)
      expect(live).toContainEqual(['exercise', 'in-its-place'])
    })

    it('S13: in an account at its 10 MB a save that makes a content smaller makes room for exactly as much, and one that makes a content larger is rejected as account-full', async () => {
      const device = await (await connect()).signInToNewAccount()
      const held = await filledWithLargest(device, A_FULL_ACCOUNT)
      const [first] = exercises(1)
      const [smaller] = await push(device, [edit('exercise', first, held.get(first) ?? Number.NaN, contentOf(MAX_CONTENT_BYTES - 10, 'x'))])

      const [tooLarge, fits, noRoom] = await push(device, [create('exercise', 'of-11-bytes', contentOf(11, 'x')), create('exercise', 'of-10-bytes', contentOf(10, 'x')), create('exercise', 'of-1-byte', 0)])
      expect(said([smaller, tooLarge, fits, noRoom])).toEqual(['ok', 'account-full', 'ok', 'account-full'])

      const [larger] = await push(device, [edit('exercise', 'of-10-bytes', versionIn(fits), contentOf(11, 'x'))])
      const [other] = await push(device, [edit('exercise', 'of-10-bytes', versionIn(fits), contentOf(10, 'y'))])
      expect(said([larger, other])).toEqual(['account-full', 'ok'])
    })

    it('S13: the contents of a record that is deleted are not counted, and those of one that is brought back are', async () => {
      const device = await (await connect()).signInToNewAccount()
      const held = await filledWithLargest(device, A_FULL_ACCOUNT)
      const [first, second] = exercises(2)
      await push(device, [first, second].map((id) => deletion('exercise', id, held.get(id) ?? Number.NaN)))

      const answers = await push(device, [create('exercise', first, LARGEST), create('exercise', second, LARGEST), create('exercise', 'one-too-many', 0)])

      expect(said(answers)).toEqual(['ok', 'ok', 'account-full'])
    })

    it('S13: a mutation that is not applied, or is sent again, counts nothing: the account still has room for exactly what is left', async () => {
      const device = await (await connect()).signInToNewAccount()
      await filledWithLargest(device, A_FULL_ACCOUNT - 2)
      const made = create('exercise', 'made', LARGEST)
      await push(device, [made])
      const [first] = exercises(1)

      const answers = await push(device, [made, create('exercise', first, LARGEST), edit('exercise', 'never-there', 1, LARGEST), { ...create('exercise', 'unknown', LARGEST), kind: 'recording' }])
      expect(said(answers)).toEqual(['ok', 'conflict', 'conflict', 'invalid'])

      expect(said(await push(device, [create('exercise', 'the-last', LARGEST), create('exercise', 'one-too-many', 0)]))).toEqual(['ok', 'account-full'])
    })

    it('S13: of two creates that are sent at once to an account with room for the contents of one, one is applied and the other is rejected as account-full', async () => {
      const device = await (await connect()).signInToNewAccount()
      await filledWithLargest(device, A_FULL_ACCOUNT - 1)

      const answers = (await Promise.all(['mine', 'theirs'].map((id) => push(device, [create('exercise', id, LARGEST)])))).flat()

      expect(said(answers).toSorted()).toEqual(['account-full', 'ok'])
      expect((await pull(device)).live).toHaveLength(A_FULL_ACCOUNT)
    })

    it('S13: an account may have 10,000 records and deletion marks: a create over that is rejected as account-full, while a deleted record is brought back, saved and deleted again', async () => {
      const server = await connect()
      const device = await server.signInToNewAccount()
      const { version: first } = await createdIn(device, 'flam')
      const [mark] = await push(device, [deletion('exercise', 'flam', first)])
      await server.leaveDeletionMarks(device.account, MAX_ACCOUNT_ROWS - 2)

      const answers = await push(device, [create('exercise', 'the-last', paradiddle()), create('exercise', 'one-too-many', paradiddle())])
      expect(said(answers)).toEqual(['ok', 'account-full'])

      const [back] = await push(device, [edit('exercise', 'flam', versionIn(mark), paradiddle('Flam'))])
      const [saved] = await push(device, [edit('exercise', 'flam', versionIn(back), paradiddle('Flam, faster'))])
      const [gone] = await push(device, [deletion('exercise', 'flam', versionIn(saved))])
      expect(said([back, saved, gone])).toEqual(['ok', 'ok', 'ok'])
      expect(said(await push(device, [create('exercise', 'one-too-many', paradiddle())]))).toEqual(['account-full'])
    })

    it('S13: once the cleanup has removed the deletion marks the account has room again, for exactly as many as before', async () => {
      const server = await connect()
      const device = await server.signInToNewAccount()
      await createdIn(device, 'flam')
      await server.leaveDeletionMarks(device.account, MAX_ACCOUNT_ROWS - 1)
      expect(said(await push(device, [create('exercise', 'drag', paradiddle())]))).toEqual(['account-full'])

      await server.letDaysPass(31)
      await server.leaveDeletionMarks(device.account, MAX_ACCOUNT_ROWS - 2)

      expect(said(await push(device, [create('exercise', 'drag', paradiddle()), create('exercise', 'one-too-many', paradiddle())]))).toEqual(['ok', 'account-full'])
    })

    it('S13: an account has 5,000 mutations applied in a day: a push that could take it past them is answered too-many and none of it is applied, and the next day there is room again', async () => {
      const server = await connect()
      const device = await server.signInToNewAccount()
      const { sent } = await applied(device, MAX_MUTATIONS_PER_DAY - 1)
      const before = await pull(device)
      const two = [create('exercise', 'flam', paradiddle('Flam')), create('exercise', 'drag', paradiddle('Drag'))]

      expect(await device.push({ account: device.account, mutations: two })).toEqual({ ok: false, error: 'too-many' })

      const { changed, live } = await pull(device)
      expect({ changed, live }).toEqual({ changed: before.changed, live: before.live })
      // One that was applied before is not counted again.
      expect(said(await push(device, [sent[0], two[0]]))).toEqual(['ok', 'ok'])
      expect(await device.push({ account: device.account, mutations: [two[1]] })).toEqual({ ok: false, error: 'too-many' })

      await server.letDaysPass(1)
      expect(said(await push(device, two))).toEqual(['ok', 'ok'])
    })

    it('S7: a push that is sent again is still answered with the versions it produced when the account has had all its mutations of the day', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { sent, answers } = await applied(device, MAX_MUTATIONS_PER_DAY)
      expect(await device.push({ account: device.account, mutations: [create('exercise', 'flam', paradiddle())] })).toEqual({ ok: false, error: 'too-many' })

      expect(await push(device, sent)).toEqual(answers)
    })

    it('S13: a mutation that is not applied is none of the 5,000 of a day', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { sent } = await applied(device, MAX_MUTATIONS_PER_DAY - MAX_MUTATIONS_PER_PUSH)
      const late = sent.map(({ id }) => create('exercise', id, paradiddle('Mine')))

      for (const _ of [1, 2]) expect(new Set(said(await push(device, late)))).toEqual(new Set(['conflict']))

      const fifty = Array.from({ length: MAX_MUTATIONS_PER_PUSH }, (_, at) => create('routine', `routine-${at}`, paradiddle()))
      expect(new Set(said(await push(device, fifty)))).toEqual(new Set(['ok']))
    })

    it.each([
      ['without a base', null],
      ['made from some version', 3],
    ])('S9: a delete %s of a record the account has no trace of is answered ok, each time it is sent, and leaves nothing behind', async (_, base) => {
      const device = await (await connect()).signInToNewAccount()
      const gone = mutation({ kind: 'exercise', id: 'never-there', base, doc: null })
      const { made, version } = await createdIn(device)

      const answers = [...(await push(device, [gone])), ...(await push(device, [gone]))]

      expect(answers).toEqual(answers.map(() => ({ status: 'ok', version: expect.any(Number) })))
      for (const answer of answers) expect(versionIn(answer)).toBeGreaterThan(version)
      const now = await pull(device)
      expect([now.changed, now.live]).toEqual([[leftBy(made, version)], [['exercise', 'paradiddle']]])
      expect(now.cursor).toBeGreaterThanOrEqual(versionIn(answers[1]))
    })

    it('S10: a delete without a base that is sent again once another device has made the record is a conflict that carries it, and the record stays', async () => {
      const device = await (await connect()).signInToNewAccount()
      const gone = mutation({ kind: 'exercise', id: 'paradiddle', base: null, doc: null })
      await push(device, [gone])
      const { made, version } = await createdIn(device)

      expect(await push(device, [gone])).toEqual([{ status: 'conflict', current: { version, doc: made.doc, savedAt: made.savedAt } }])

      expect((await pull(device)).changed).toEqual([leftBy(made, version)])
    })

    it('S13: a push of 50 mutations is applied', async () => {
      const device = await (await connect()).signInToNewAccount()

      const held = await filled(device, MAX_MUTATIONS_PER_PUSH)

      expect((await pull(device)).live).toEqual(exercises(MAX_MUTATIONS_PER_PUSH).map((id) => ['exercise', id]))
      expect(new Set([...held.values()].map(({ version }) => version)).size).toBe(1)
    })

    it.each<[string, () => unknown[]]>([
      ['more than 50 mutations', () => exercises(MAX_MUTATIONS_PER_PUSH + 1).map((id) => create('exercise', id, paradiddle(id)))],
      ['two mutations for one record', () => [create('exercise', 'flam', paradiddle('Flam')), create('exercise', 'paradiddle', paradiddle('Mine')), create('exercise', 'paradiddle', paradiddle('Theirs'))]],
      ['more contents than a push may carry', () => exercises(5).map((id) => create('exercise', id, contentOf(MAX_CONTENT_BYTES, 'x')))],
      ['two mutations with one mutation id', () => exercises(3).map((id) => ({ ...create('exercise', id, paradiddle(id)), mutationId: id === 'exercise-0001' ? 'mutation-of-its-own' : 'one-mutation-id' }))],
    ])('S13: a push that holds %s is answered bad-request, and none of it is applied', async (_, mutations) => {
      const device = await (await connect()).signInToNewAccount()

      expect(await device.push({ account: device.account, mutations: mutations() })).toEqual({ ok: false, error: 'bad-request' })

      expect(await pull(device)).toEqual({ cursor: 0, changed: [], live: [] })
    })

    it('S6: two accounts that use one id for a record, and one id for a mutation, each have their own', async () => {
      const server = await connect()
      const [device, another] = [await server.signInToNewAccount(), await server.signInToNewAccount()]
      const mine = create('exercise', 'paradiddle', paradiddle('Mine'))
      const theirs = { ...create('exercise', 'paradiddle', paradiddle('Theirs')), mutationId: mine.mutationId }

      const [myVersion] = (await push(device, [mine])).map(versionIn)
      const [theirVersion] = (await push(another, [theirs])).map(versionIn)

      expect(await pull(device)).toEqual({ cursor: myVersion, changed: [leftBy(mine, myVersion)], live: [['exercise', 'paradiddle']] })
      expect(await pull(another)).toEqual({ cursor: theirVersion, changed: [leftBy(theirs, theirVersion)], live: [['exercise', 'paradiddle']] })
    })

    it('S13: a push whose account id holds half a character is a bad request, and nothing is applied', async () => {
      const device = await (await connect()).signInToNewAccount()
      const mutations = [create('exercise', 'paradiddle', paradiddle())]

      expect(await device.push({ account: `${device.account}\ud83e`, mutations })).toEqual({ ok: false, error: 'bad-request' })

      expect(await pull(device)).toEqual({ cursor: 0, changed: [], live: [] })
    })

    it('S18: a push that names another account is answered wrong-account, and nothing is applied', async () => {
      const server = await connect()
      const [device, another] = [await server.signInToNewAccount(), await server.signInToNewAccount()]
      const mutations = [create('exercise', 'paradiddle', paradiddle())]

      expect(await device.push({ account: another.account, mutations })).toEqual({ ok: false, error: 'wrong-account' })
      expect(await device.push({ account: 'no-account-at-all', mutations })).toEqual({ ok: false, error: 'wrong-account' })

      expect(await pull(device)).toEqual({ cursor: 0, changed: [], live: [] })
      expect(await pull(another)).toEqual({ cursor: 0, changed: [], live: [] })
    })
  })

  describe('a pull', () => {
    it('S14: an account that nothing was pushed to has no records, and its counter is at 0', async () => {
      const device = await (await connect()).signInToNewAccount()

      expect(await pull(device)).toEqual({ cursor: 0, changed: [], live: [] })
    })

    it('S14: without since a pull returns every record, deleted ones too, names those that are not deleted, and gives the counter', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { made: flam, version: first } = await createdIn(device, 'flam')
      const { version: second } = await createdIn(device, 'paradiddle')
      const gone = deletion('exercise', 'paradiddle', second)
      const third = versionIn((await push(device, [gone]))[0])

      const all = await pull(device)

      expect(all).toEqual({ cursor: third, changed: [leftBy(flam, first), leftBy(gone, third)], live: [['exercise', 'flam']] })
      expect(await pull(device)).toEqual(all)
    })

    it('S14: with since a pull returns only the records written after that version, and still names every record that is not deleted', async () => {
      const device = await (await connect()).signInToNewAccount()
      const { version: first } = await createdIn(device, 'flam')
      const { version: second } = await createdIn(device, 'paradiddle')
      const saved = edit('exercise', 'flam', first, paradiddle('Flam, faster'))
      const third = versionIn((await push(device, [saved]))[0])
      const everyName = [
        ['exercise', 'flam'],
        ['exercise', 'paradiddle'],
      ]

      expect(await pull(device, second)).toEqual({ cursor: third, changed: [leftBy(saved, third)], live: everyName })
      expect(await pull(device, third)).toEqual({ cursor: third, changed: [], live: everyName })
    })

    it('S14: a push that lands during a pull is wholly in the pull’s answer or wholly after its cursor', async () => {
      const device = await (await connect()).signInToNewAccount()
      await createdIn(device, 'drag')
      const both = [create('exercise', 'flam', paradiddle('Flam')), create('exercise', 'paradiddle', paradiddle())]

      const [answers, snapshot] = await Promise.all([push(device, both), pull(device)])

      expectWhollyInOrAfter(snapshot, both, versionIn(answers[0]))
    })

    it('S14: 120 records that were pushed one by one come back in three answers, each from the cursor of the one before, lowest versions first and deleted ones too, and only the last names the live records and has the counter', async () => {
      const device = await (await connect()).signInToNewAccount()
      const made: ChangedRecord[] = []
      for (const id of exercises(120)) made.push(...(await pushedTogether(device, [id])))
      const deletionMarks: ChangedRecord[] = []
      for (const { id, version } of [made[9], made[69]]) {
        const gone = deletion('exercise', id, version)
        deletionMarks.push(leftBy(gone, versionIn((await push(device, [gone]))[0])))
      }
      const kept = made.filter(({ id }) => deletionMarks.every((gone) => gone.id !== id))
      const inOrder = [...kept, ...deletionMarks]

      const first = await pullAnswer(device)
      const second = await pullAnswer(device, first.cursor)
      const third = await pullAnswer(device, second.cursor)

      expect(first).toEqual({ more: true, cursor: inOrder[49].version, changed: inOrder.slice(0, 50), live: [] })
      expect(second).toEqual({ more: true, cursor: inOrder[99].version, changed: inOrder.slice(50, 100), live: [] })
      expect({ ...third, live: third.live.toSorted(byName) }).toEqual({ more: false, cursor: deletionMarks[1].version, changed: inOrder.slice(100), live: kept.map(({ kind, id }) => [kind, id]) })
    })

    it('S14: a version is never split: after a push of 30 records and a push of 50, the first answer holds the 30 and the second the 50', async () => {
      const device = await (await connect()).signInToNewAccount()
      const thirty = await pushedTogether(device, exercises(30))
      const fifty = await pushedTogether(device, exercises(50, 30))

      const first = await pullAnswer(device)
      const second = await pullAnswer(device, first.cursor)

      expect({ ...first, changed: byRecord(first.changed) }).toEqual({ more: true, cursor: thirty[0].version, changed: thirty, live: [] })
      expect({ ...second, changed: byRecord(second.changed), live: second.live.toSorted(byName) }).toEqual({
        more: false,
        cursor: fifty[0].version,
        changed: fifty,
        live: [...thirty, ...fifty].map(({ kind, id }) => [kind, id]),
      })
    })

    it('S14: an answer ends with the version that takes its contents past 1 MB, which is still wholly in it', async () => {
      const device = await (await connect()).signInToNewAccount()
      const contents = [[LARGEST, LARGEST], [LARGEST], ['a small one', LARGEST], ['a small one'], [LARGEST]]
      const versions: number[] = []
      for (const [at, docs] of contents.entries()) versions.push(versionIn((await push(device, docs.map((doc, n) => create('exercise', `made-${at}-${n}`, doc))))[0]))

      const { parts, last } = await pullParts(device)

      expect([...parts, last].map(({ changed }) => [...new Set(changed.map(({ version }) => version))])).toEqual([versions.slice(0, 3), versions.slice(3)])
      expect(parts[0].changed).toHaveLength(5)
      expect(last).toMatchObject({ more: false, cursor: versions[4] })
    })

    it('S14: an answer whose contents are a byte short of 1 MB goes on with the next version, and one that reaches 1 MB ends there: as the last, or as a part when there is more', async () => {
      const device = await (await connect()).signInToNewAccount()
      const pushOf = async (name: string, docs: string[]) => versionIn((await push(device, docs.map((doc, at) => create('exercise', `${name}-${at}`, doc))))[0])
      await pushOf('short', [LARGEST, LARGEST, LARGEST, contentOf(MAX_CONTENT_BYTES - 1, 'x')])
      const second = await pushOf('next', [LARGEST])
      const third = await pushOf('full', [LARGEST, LARGEST, LARGEST, LARGEST])

      const first = await pullAnswer(device)
      const rest = await pullAnswer(device, second)

      expect([first.more, first.cursor, first.changed.length]).toEqual([true, second, 5])
      expect([rest.more, rest.cursor, rest.changed.length, rest.live.length]).toEqual([false, third, 4, 9])

      await pushOf('more', ['a small one'])
      const part = await pullAnswer(device, second)
      expect([part.more, part.cursor, part.changed.length]).toEqual([true, third, 4])
    })

    it('S14: a deleted record has no content, so an answer goes on past any number of large ones that were deleted', async () => {
      const device = await (await connect()).signInToNewAccount()
      const held = await filledWithLargest(device, 8)
      for (const [id, version] of held) await push(device, [deletion('exercise', id, version)])

      const answer = await pullAnswer(device)

      expect([answer.more, answer.changed.length, answer.live]).toEqual([false, 8, []])
    })

    it('S14: a push that lands between two parts is in a later answer, and no record is lost or comes twice', async () => {
      const device = await (await connect()).signInToNewAccount()
      const before = [...(await pushedTogether(device, exercises(30))), ...(await pushedTogether(device, exercises(30, 30)))]
      const first = await pullAnswer(device)
      expect(first.more).toBe(true)

      const between = await pushedTogether(device, exercises(3, 60))
      const { parts, last } = await pullParts(device, first.cursor)

      const later = [...parts, last].flatMap((answer) => answer.changed)
      expect(later).toEqual(expect.arrayContaining(between))
      expect(byRecord([...first.changed, ...later])).toEqual([...before, ...between])
      expect(last.cursor).toBe(between[0].version)
      expect(last.live.toSorted(byName)).toEqual([...before, ...between].map(({ kind, id }) => [kind, id]))
    })

    it('S14: of two records that are saved again between two parts, the one not yet delivered comes once, at its newer version, and the one already delivered comes again', async () => {
      const device = await (await connect()).signInToNewAccount()
      const [early] = await pushedTogether(device, exercises(30))
      const [late] = await pushedTogether(device, exercises(30, 30))
      const first = await pullAnswer(device)
      expect(first.changed).toContainEqual(early)
      expect(first.changed).not.toContainEqual(late)

      const [lateAgain, earlyAgain] = [edit('exercise', late.id, late.version, paradiddle('Late, saved again')), edit('exercise', early.id, early.version, paradiddle('Early, saved again'))]
      const newer = versionIn((await push(device, [lateAgain, earlyAgain]))[0])
      const { parts, last } = await pullParts(device, first.cursor)

      const delivered = [...first.changed, ...parts.flatMap((part) => part.changed), ...last.changed]
      expect(delivered.filter(({ id }) => id === late.id)).toEqual([leftBy(lateAgain, newer)])
      expect(delivered.filter(({ id }) => id === early.id)).toEqual([early, leftBy(earlyAgain, newer)])
      expect(delivered).toHaveLength(61)
    })

    it('S14: a pull from the counter itself is the last answer at once: it holds no record and names the live ones', async () => {
      const device = await (await connect()).signInToNewAccount()
      const made = await pushedTogether(device, exercises(3))
      const [{ version: counter }] = made

      const answer = await pullAnswer(device, counter)

      expect({ ...answer, live: answer.live.toSorted(byName) }).toEqual({ more: false, cursor: counter, changed: [], live: made.map(({ kind, id }) => [kind, id]) })
    })

    it('S14: whatever the sizes of the pushes, no answer holds more than 50 records or a part of a version, and together the answers hold every record once', async () => {
      const device = await (await connect()).signInToNewAccount()
      const held = new Map<string, ChangedRecord>()
      const hold = (records: ChangedRecord[]) => records.forEach((record) => held.set(record.id, record))
      let pushed = 0
      for (const size of [50, 1, 49, 2, 50, 50, 3, 47, 26, 25, 50, 7, 1, 1, 48]) {
        hold(await pushedTogether(device, exercises(size, pushed)))
        pushed += size
      }
      // Saved again and deleted here and there, which leaves versions that hold fewer records than their push wrote.
      const every = (nth: number, from: number) => [...held.values()].filter((_, at) => at % nth === from)
      const again = every(7, 0).slice(0, MAX_MUTATIONS_PER_PUSH).map(({ id, version }) => edit('exercise', id, version, paradiddle(`${id}, saved again`)))
      const savedAt = versionIn((await push(device, again))[0])
      hold(again.map((mutation) => leftBy(mutation, savedAt)))
      const gone = every(11, 3).map(({ id, version }) => deletion('exercise', id, version))
      const deletedAt = versionIn((await push(device, gone))[0])
      hold(gone.map((mutation) => leftBy(mutation, deletedAt)))

      const { parts, last } = await pullParts(device)

      const answers = [...parts, last]
      for (const { changed } of answers) {
        expect(changed.length).toBeLessThanOrEqual(MAX_PULL_RECORDS)
        expect(changed.map(({ version }) => version)).toEqual(changed.map(({ version }) => version).toSorted((one, other) => one - other))
      }
      for (const part of parts) expect({ live: part.live, cursor: part.cursor }).toEqual({ live: [], cursor: part.changed.at(-1)?.version })
      // No part of a version: a version that is in one answer is in no other.
      const versions = answers.flatMap(({ changed }) => [...new Set(changed.map(({ version }) => version))])
      expect(new Set(versions).size).toBe(versions.length)
      expect(byRecord(answers.flatMap(({ changed }) => changed))).toEqual(byRecord([...held.values()]))
      expect(answers.length).toBeGreaterThanOrEqual(Math.ceil(held.size / MAX_PULL_RECORDS))
      expect({ cursor: last.cursor, live: last.live.toSorted(byName) }).toEqual({
        cursor: deletedAt,
        live: byRecord([...held.values()].filter(({ doc }) => doc !== null)).map(({ kind, id }) => [kind, id]),
      })
    })

    it.each<[string, Content]>([
      ['an exercise as the app stores it', { exercise: { id: 'paradiddle', title: 'Paradiddle', tempo: { start: 80 }, measures: [[{ hand: 'R' }, { hand: 'L' }], []] }, source: 'own' }],
      ['an object with nothing in it', {}],
      ['a list', [1, [2, null], {}, 'three']],
      ['a text', 'just a text'],
      ['a text that reads like JSON', '{"exercise":null}'],
      ['an empty text', ''],
      ['the number 0', 0],
      ['false', false],
      ['made of quotes, line breaks and characters beyond ASCII', { title: 'Übung "Paradiddle"\n\t\\ 🥁 \u2028 \u0000' }],
      ['made of numbers of every size', [1.5, -1e-7, 1e21, Number.MAX_SAFE_INTEGER, -Number.MAX_VALUE]],
    ])('S17: a content that is %s comes back as it was sent, in a pull and in a conflict', async (_, doc) => {
      const device = await (await connect()).signInToNewAccount()

      const [version] = (await push(device, [create('routine', 'warm-up', doc)])).map(versionIn)

      expect(await pull(device)).toMatchObject({ changed: [{ kind: 'routine', id: 'warm-up', version, doc }], live: [['routine', 'warm-up']] })
      expect(await push(device, [create('routine', 'warm-up', paradiddle())])).toMatchObject([{ status: 'conflict', current: { version, doc } }])
    })

    it('S17: a content comes back with its fields in the order they were sent in, in a pull and in a conflict', async () => {
      const device = await (await connect()).signInToNewAccount()
      const doc = { source: 'own', exercise: { title: 'Paradiddle', id: 'paradiddle', measures: [{ voice: 'hands', beats: [] }], tempo: { start: 80 } }, added: null }
      const asSent = JSON.stringify(doc)

      await push(device, [create('exercise', 'paradiddle', doc)])

      const { changed } = await pull(device)
      expect(changed.map((record) => JSON.stringify(record.doc))).toEqual([asSent])
      const [answer] = await push(device, [create('exercise', 'paradiddle', paradiddle())])
      expect(answer.status === 'conflict' && JSON.stringify(answer.current?.doc)).toBe(asSent)
    })

    it('S18: a pull that names another account is answered wrong-account', async () => {
      const server = await connect()
      const [device, another] = [await server.signInToNewAccount(), await server.signInToNewAccount()]

      expect(await device.pull({ account: another.account })).toEqual({ ok: false, error: 'wrong-account' })
      expect(await device.pull({ account: 'no-account-at-all' })).toEqual({ ok: false, error: 'wrong-account' })
    })
  })
}
