/**
 * One sync run: the device sends its unsent changes, and then receives what changed in the account.
 *
 * The run only carries things between the device store and the server. What is stored is decided by the
 * steps in `steps.ts`, each on what IndexedDB holds at that moment; what the run remembers from one request
 * to the next is nothing but the account it started for.
 */

import { newMutationId } from '../lib/newId'
import { connection, syncing } from '../store/device'
import type { DeviceStore } from '../store/deviceStore'
import { nameOf } from '../store/held'
import type { RecordKey } from '../store/record'
import { MAX_MUTATIONS_PER_PUSH, type PullAnswer } from './protocol'
import type { Failure, SyncRoutes } from './server'
import { answering, receiving, sending } from './steps'

/**
 * How a run ended.
 * - `synced`: everything that could be sent was sent, and everything the account had was received.
 * - `not-connected`: the device is connected to no account, or was disconnected from the run's account on
 *   the way. Nothing was sent, or nothing more.
 * - `session-ended`: the device's session with its account has ended, or another account waits for the
 *   user's answer (rules Y3 and A10). Nothing was sent, or nothing more once that was known.
 * - `not-stored`: the device store has no IndexedDB behind it, so nothing a run does could be stored.
 * - anything else is why a request brought no answer to work with (rule Y13). Nothing is lost, and the next
 *   run tries again. `not-signed-in` says that the session has ended.
 */
export type Ended = 'synced' | 'not-connected' | 'session-ended' | 'not-stored' | Failure

/** What a run hands to whoever asked for it. */
export interface Outcome {
  ended: Ended
  /** The records whose delete was dropped because the account had a newer edit: the user is told that they were kept (rule Y6). */
  kept: RecordKey[]
}

/** Fresh mutation ids, one for each mutation a push can hold. */
const freshIds = () => Array.from({ length: MAX_MUTATIONS_PER_PUSH }, newMutationId)

/**
 * Sends until nothing that can be sent is left, in as many requests as that takes (rules Y4 and Y16).
 * A record that the server refuses is not sent again in this run (rule Y8). Gives why it stopped before
 * that, if it did. The records whose delete was dropped are added to `kept`.
 */
async function sendAll(store: DeviceStore, server: SyncRoutes, account: string, kept: RecordKey[]): Promise<Failure | undefined> {
  const refused = new Set<string>()
  for (;;) {
    const mutations = await store.carryOut(sending(account, freshIds(), refused))
    if (mutations.length === 0) return undefined
    const reply = await server.push({ account, mutations })
    if (!reply.ok) return reply.error
    const { answers } = reply.value
    kept.push(...(await store.carryOut(answering(account, mutations, answers))))
    for (const [at, mutation] of mutations.entries()) if (answers[at].status === 'rejected') refused.add(nameOf(mutation))
  }
}

/** Whether an answer gets a pull on from where it started. A part that does not would be pulled for ever. */
const getsOn = (pulled: PullAnswer, since: number | undefined) => !pulled.more || pulled.cursor > (since ?? 0)

/**
 * One request of a pull, from the cursor `since` or for everything, and what its answer came to: how the
 * run ends with it, or that the account has more (rules Y10, Y11 and Y13).
 */
async function receiveOnce(store: DeviceStore, server: SyncRoutes, account: string, since: number | undefined): Promise<Ended | 'more'> {
  const reply = await server.pull(since === undefined ? { account } : { account, since })
  if (!reply.ok) return reply.error
  if (!getsOn(reply.value, since)) return 'no-answer'
  if (!(await store.carryOut(receiving(account, reply.value)))) return 'not-connected'
  return reply.value.more ? 'more' : 'synced'
}

/**
 * Receives what changed in the account since the cursor the device has stored, or everything when it has
 * none, answer by answer until one says that there is no more. The cursor is read from the store before
 * each request, so a pull goes on from what was stored and from nothing else. Whether the device still
 * syncs with the account is read with it: a run asks for nothing more once the session has ended (rule Y3).
 */
async function receiveAll(store: DeviceStore, server: SyncRoutes, account: string): Promise<Ended> {
  for (;;) {
    const connected = syncing(await store.carryOut(connection), account)
    if (typeof connected === 'string') return connected
    const pulled = await receiveOnce(store, server, account, connected.cursor)
    if (pulled !== 'more') return pulled
  }
}

/** How a run of the store's device with `server` ends. It fails only when the store can store nothing any more. */
async function ended(store: DeviceStore, server: SyncRoutes, kept: RecordKey[]): Promise<Ended> {
  if (store.mode() !== 'stored') return 'not-stored'
  const connected = syncing(await store.carryOut(connection))
  if (typeof connected === 'string') return connected
  return (await sendAll(store, server, connected.account, kept)) ?? (await receiveAll(store, server, connected.account))
}

/**
 * One sync run of the device whose store this is, with the account it is connected to: it sends, then
 * receives (rules Y4 to Y16). It always resolves. Nothing makes sure here that it is the only run of the
 * device: see `sync.ts`.
 */
export async function runOnce(store: DeviceStore, server: SyncRoutes): Promise<Outcome> {
  const kept: RecordKey[] = []
  // The one thing that fails is the store, which runs from memory from then on.
  return { ended: await ended(store, server, kept).catch((): Ended => 'not-stored'), kept }
}
