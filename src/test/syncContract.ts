import { describe, expect, it } from 'vitest'
import type { Content, ErrorCode, Kind, Mutation, PullAnswer, PullQuery, PushAnswer, PushAnswers } from '../sync/protocol'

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
}

let made = 0

/** A mutation as a device makes it: with an id of its own, and saved at a time of its own. */
function mutation(change: Pick<Mutation, 'kind' | 'id' | 'base' | 'doc'>): Mutation {
  made += 1
  return { mutationId: `mutation-${made}`, savedAt: 1_800_000_000_000 + made, ...change }
}

/** A save of a record that the account never had, as far as the device knows. */
const create = (kind: Kind, id: string, doc: Content) => mutation({ kind, id, base: null, doc })

/** A content that no other record of the suite has. */
const paradiddle = (title = 'Paradiddle'): Content => ({ exercise: { title, tempo: { start: 80 + made } } })

/** The record that a mutation leaves in the account when it is applied at a version. */
const leftBy = ({ kind, id, doc, savedAt }: Mutation, version: number) => ({ kind, id, version, doc, savedAt })

/** A push as the account's own device sends it, and its answers. It fails the test if the server refuses. */
async function push(device: SignedInDevice, mutations: unknown[]): Promise<PushAnswer[]> {
  const answered = await device.push({ account: device.account, mutations })
  if (!answered.ok) throw new Error(`The push was answered ${answered.error}`)
  return answered.value.answers
}

/** The version that a mutation produced. It fails the test if the mutation was not answered `ok`. */
function versionIn(answer: PushAnswer): number {
  if (answer.status !== 'ok') throw new Error(`The mutation was answered ${JSON.stringify(answer)}`)
  return answer.version
}

/** A pull as the account's own device sends it, and its answer. It fails the test if the server refuses. */
async function pull(device: SignedInDevice, since?: number): Promise<PullAnswer> {
  const answered = await device.pull({ account: device.account, since })
  if (!answered.ok) throw new Error(`The pull was answered ${answered.error}`)
  return answered.value
}

/** Registers the suite's tests against a server. `connect` is asked once for each test. */
export function syncContract(connect: () => SyncServer | Promise<SyncServer>): void {
  describe('a push', () => {
    it('S8: a mutation without a base for a record the account never had creates the record', async () => {
      const device = await (await connect()).signInToNewAccount()
      const made = create('exercise', 'paradiddle', paradiddle())

      const [answer] = await push(device, [made])

      expect(answer).toEqual({ status: 'ok', version: expect.any(Number) })
      const version = versionIn(answer)
      expect(await pull(device)).toEqual({ cursor: version, changed: [leftBy(made, version)], live: [['exercise', 'paradiddle']] })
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

    it('S18: a pull that names another account is answered wrong-account', async () => {
      const server = await connect()
      const [device, another] = [await server.signInToNewAccount(), await server.signInToNewAccount()]

      expect(await device.pull({ account: another.account })).toEqual({ ok: false, error: 'wrong-account' })
      expect(await device.pull({ account: 'no-account-at-all' })).toEqual({ ok: false, error: 'wrong-account' })
    })
  })
}
