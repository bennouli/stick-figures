import { act } from '@testing-library/react'
import { removing } from '../store/held'
import type { RecordKey } from '../store/record'
import type { Content, Mutation } from '../sync/protocol'
import { standInServer } from './standInServer'
import { signedIn, type SyncingDevice } from './sync'
import { push, type SyncServer } from './sync.contract'
import { otherDevice } from './tabs'

// A swap as two devices of one account make it on the stand-in server (rule Y6): both change the same
// record, and the one whose change reaches the account second finds a conflict and sets its own aside.

/** When the two versions of a swap made here were saved: the times the swap question shows. */
export const SAVED = { inAccount: Date.UTC(2026, 11, 22, 9, 30), onDevice: Date.UTC(2026, 11, 21, 18, 4) }

export interface TwoDevices {
  server: SyncServer
  /** The app's device. */
  here: SyncingDevice
  /** Another device of the same account. It shares nothing with the app's but the account. */
  there: SyncingDevice
  /** A sync run of the app's device. Resolves once the app has drawn what the run stored. */
  run(): Promise<unknown>
}

/** Two devices of one account that holds `records`, which both devices have received. */
export async function twoDevices(...records: Mutation[]): Promise<TwoDevices> {
  const server = standInServer()
  const account = await server.signInToNewAccount()
  await push(account, records)
  const here = await signedIn(account)
  const there = await signedIn(account, await otherDevice())
  const run = () => act(() => here.sync())
  await run()
  await there.sync()
  return { server, here, there, run }
}

/**
 * The other device saves `theirs` as the record `key` and sends it, or deletes the record when `theirs` is
 * null. The app's device hears nothing of it before its next run.
 */
export async function changedElsewhere({ there }: TwoDevices, key: RecordKey, theirs: Content | null, at = SAVED.inAccount) {
  if (theirs === null) there.store.change(removing(key, at))
  else there.save(key, theirs, at)
  await there.sync()
}

/**
 * Makes a swap of the record `key` on the app's device: the other device changes the record first (see
 * `changedElsewhere`), then this device saves `mine` from the version before that, and its run meets the
 * conflict. `theirs` null is a swap with no account's version; after `daysLater` of more than 30 the account
 * has no trace of the record left either.
 */
export async function swapped(devices: TwoDevices, key: RecordKey, theirs: Content | null, mine: Content, daysLater = 0) {
  await changedElsewhere(devices, key, theirs)
  if (daysLater > 0) await devices.server.letDaysPass(daysLater)
  await act(async () => {
    devices.here.save(key, mine, SAVED.onDevice)
    await devices.here.sync()
  })
  const made = await devices.here.held(key)
  if (made?.state !== 'swapped') throw new Error(`The record is ${made?.state ?? 'not there'}, not swapped`)
  return made
}
