import { describe, expect, it } from 'vitest'
import type { ErrorCode, PullAnswer, PullQuery, PushAnswers } from '../sync/protocol'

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

/** A pull as the account's own device sends it, and its answer. It fails the test if the server refuses. */
async function pull(device: SignedInDevice, since?: number): Promise<PullAnswer> {
  const answered = await device.pull({ account: device.account, since })
  if (!answered.ok) throw new Error(`The pull was answered ${answered.error}`)
  return answered.value
}

/** Registers the suite's tests against a server. `connect` is asked once for each test. */
export function syncContract(connect: () => SyncServer | Promise<SyncServer>): void {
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
