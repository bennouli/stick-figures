import { type Account, type Connected, connecting, connection, type DeviceStep, type Session } from '../store/device'
import { type DeviceStore, deviceStore } from '../store/deviceStore'
import { heldAt, saving } from '../store/held'
import { type DeviceRecord, type RecordKey, seen } from '../store/record'
import type { Content } from '../sync/protocol'
import { type Outcome, runOnce } from '../sync/run'
import { type Line, standInServer, unreliable } from './standInServer'
import type { SignedInDevice } from './sync.contract'

// A device that syncs, as the tests of the sync run have it: a device store that is connected to an account
// on the stand-in server, over a line that the test can break. Two of them on one account are two devices.

export interface SyncingDevice {
  store: DeviceStore
  /** The line to the server, with everything that was sent over it. */
  line: Line
  /** One sync run of this device, and how it ended. */
  sync(): Promise<Outcome>
  /** The account the device is connected to and the cursor it has stored, as IndexedDB holds them. */
  connected(): Promise<Connected | undefined>
  /** The record the device holds under a key, once everything it was told to store is stored. */
  held(key: RecordKey): Promise<DeviceRecord | undefined>
  /** The user saves a record from an editor that has opened what the device holds for it now. */
  save(key: RecordKey, doc: Content, now?: number): void
}

/** The account that a device of the stand-in server is signed in to, as the device remembers it: under its id, with an address made of it. */
export const accountOf = ({ account }: Pick<SignedInDevice, 'account'>): Account => ({ id: account, email: `${account}@example.com` })

/** What a device remembers of the account `id` that it is connected to: its session holds unless said otherwise, and it has stored a pull up to `cursor`, or none. */
export const connectedTo = (id: string, cursor?: number, session: Session = 'holds'): Connected => ({ account: id, email: `${id}@example.com`, session, ...(cursor !== undefined && { cursor }) })

/** A step that says what the device knows of its session with the account it is connected to, as the app does when the server has said so. */
export const withSession =
  (session: Session): DeviceStep<void> =>
  ({ remembered }) => ({ changes: [], remembered: { ...remembered, ...(remembered.connected && { connected: { ...remembered.connected, session } }) }, answer: undefined })

/** A new account on a stand-in server of its own, as the server knows it: what a test pushes to and pulls from as another device would. */
export const newAccount = (): Promise<SignedInDevice> => standInServer().signInToNewAccount()

/**
 * A device store with a line of its own to an account, connected to that account unless `connect` says
 * not to. The store is the app's unless another is given.
 */
export async function signedIn(account: SignedInDevice, store: DeviceStore = deviceStore(), connect = true): Promise<SyncingDevice> {
  const line = unreliable(account)
  if (connect && (await store.carryOut(connecting(accountOf(account)))) === 'holds-another') throw new Error('The device holds the data of another account')
  return {
    store,
    line,
    sync: () => runOnce(store, line),
    connected: () => store.carryOut(connection),
    held: async (key) => {
      await store.settled()
      return heldAt(store.records(), key)
    },
    save: (key, doc, now = 1000) => store.change(saving(key, doc, seen(heldAt(store.records(), key)), now)),
  }
}

/** The mutations of every push that went over a line, one list for each push. */
export const pushes = (line: Line) => line.requests.flatMap((request) => ('push' in request ? [request.push.mutations] : []))
/** The cursor that every pull over a line asked from, in order. undefined: a complete pull. */
export const pulls = (line: Line) => line.requests.flatMap((request) => ('pull' in request ? [request.pull.since] : []))
