/**
 * The steps of a sync run: what is made of everything the device holds when it sends, when an answer to
 * what it sent arrives, and when it receives what changed in the account.
 *
 * Each is a `DeviceStep`: a pure function that the device store carries out on what IndexedDB holds at that
 * moment, in the transaction that writes it (rule D11). Each does nothing on a device that is not, or is no
 * longer, connected to the account its request names (rule Y15), and nothing is put together to be sent
 * for a device whose session with that account has ended (rule Y3). What becomes of one record is said by the
 * transitions in `store/record.ts`; here they are made to all the records a step touches.
 */

import { parseContent } from '../store/content'
import { type Connected, type Device, type DeviceStep, type Remembered, syncing } from '../store/device'
import { type Change, nameOf } from '../store/held'
import { answer, type DeviceRecord, notInLive, type RecordKey, receive, send } from '../store/record'
import { contentSize, KINDS, type LastPull, MAX_MUTATIONS_PER_PUSH, MAX_PUSH_CONTENT_BYTES, type Mutation, type PullAnswer, type PushAnswer } from './protocol'

/**
 * The account as the device remembers it, when it is the one a request named: what an answer to that
 * request is stored for (rule Y15). An answer is stored also when the session has ended since: it is still
 * this account's.
 */
const connectedTo = (account: string, { remembered }: Device): Connected | undefined => (remembered.connected?.account === account ? remembered.connected : undefined)

/** Whether a run of the device with the account may send: the device is connected to it, and its session is believed to hold (rule Y3). */
const syncsWith = (account: string, { remembered }: Device) => typeof syncing(remembered.connected, account) !== 'string'

/**
 * The order in which records are sent: exercises, then routines, then the rest, so that a routine reaches
 * the account after the exercises it uses (rule Y16). Within a kind the order stays the one in which
 * IndexedDB holds them, which is that of their ids.
 */
const byKind = (one: DeviceRecord, other: DeviceRecord) => KINDS.indexOf(one.kind) - KINDS.indexOf(other.kind)

/** Whether this version of the app can read what the record holds. What it cannot read, it does not send (rule D10). A delete holds nothing. */
const canBeRead = (record: DeviceRecord) => record.state !== 'unsent' || record.doc === null || parseContent[record.kind](record.doc).ok

/** How large the content of a mutation is. A delete has none. */
const sizeOf = ({ doc }: Mutation) => (doc === null ? 0 : contentSize(doc))

/** The records that a push may hold, in the order in which they are sent. None on a device that does not sync with the account. */
const sendable = (account: string, device: Device, refused: ReadonlySet<string>) =>
  syncsWith(account, device) ? [...device.held.values()].filter((record) => !refused.has(nameOf(record)) && canBeRead(record)).sort(byKind) : []

/** A push while it is put together: its mutations so far, and whether it takes one more (rule Y16). */
function pushSoFar() {
  const mutations: Mutation[] = []
  let bytes = 0
  return {
    mutations,
    isFull: () => mutations.length === MAX_MUTATIONS_PER_PUSH,
    /** Whether the contents still fit with this mutation. The first mutation always fits, however large it is. */
    takes: (mutation: Mutation) => mutations.length === 0 || bytes + sizeOf(mutation) <= MAX_PUSH_CONTENT_BYTES,
    add(mutation: Mutation) {
      bytes += sizeOf(mutation)
      mutations.push(mutation)
    },
  }
}

/** The mutation that a record has on its way. */
const onItsWay = (record: DeviceRecord) => (record.state === 'unsent' ? record.sent : undefined)

/**
 * The next push of a run (rules Y4, Y8 and Y16): the mutations to send, each stored on its record before
 * the request goes out. There are none when nothing that can be sent is left.
 *
 * It holds at most `MAX_MUTATIONS_PER_PUSH` mutations and `MAX_PUSH_CONTENT_BYTES` of contents, and at
 * least one mutation however large. The first record that does not fit ends it, so the order holds from
 * one push to the next. `ids` are fresh mutation ids, one for each mutation a push can hold; `refused`
 * names (`nameOf`) the records that the server has refused in this run, which are not sent again in it.
 */
export const sending =
  (account: string, ids: readonly string[], refused: ReadonlySet<string>): DeviceStep<Mutation[]> =>
  (device) => {
    const changes: Change[] = []
    const push = pushSoFar()
    for (const record of sendable(account, device, refused)) {
      if (push.isFull()) break
      const next = send(record, ids[push.mutations.length])
      const mutation = onItsWay(next)
      if (mutation && !push.takes(mutation)) break
      if (next !== record) changes.push([record, next])
      if (mutation) push.add(mutation)
    }
    return { changes, answer: push.mutations }
  }

/**
 * The records while a step goes over them: what is held by now, the changes made so far, and the counter
 * that new arrival numbers come from.
 */
function working({ held, remembered }: Device) {
  const now = new Map(held)
  const changes: Change[] = []
  let arrival = remembered.arrival
  return {
    at: (key: RecordKey) => now.get(nameOf(key)),
    all: () => [...now.values()],
    holds: (name: string) => now.has(name),
    /** The next arrival number. It is taken once a record that is put has it. */
    next: () => arrival + 1,
    /** Holds `record` under `key` from now on. undefined: nothing. */
    put({ kind, id }: RecordKey, record: DeviceRecord | undefined) {
      const name = nameOf({ kind, id })
      if (record === now.get(name)) return
      if (record?.arrival === arrival + 1) arrival += 1
      changes.push([{ kind, id }, record])
      if (record) now.set(name, record)
      else now.delete(name)
    },
    changes,
    /** What the device remembers once the step is made, connected as given. */
    remembered: (connected: Remembered['connected']): Remembered => ({ arrival, ...(connected && { connected }) }),
  }
}

/**
 * What the answers to a push make of the records (rules Y5 to Y8 and Y15). `answers` holds one answer for
 * each of `mutations`, in their order. Gives back the records whose delete was dropped, which the user is
 * told of (rule Y6).
 */
export const answering =
  (account: string, mutations: readonly Mutation[], answers: readonly PushAnswer[]): DeviceStep<RecordKey[]> =>
  (device) => {
    if (!connectedTo(account, device)) return { changes: [], answer: [] }
    const records = working(device)
    const kept: RecordKey[] = []
    mutations.forEach((mutation, at) => {
      const made = answer(records.at(mutation), mutation.mutationId, answers[at], records.next())
      records.put(mutation, made.record)
      if (made.kept) kept.push({ kind: mutation.kind, id: mutation.id })
    })
    return { changes: records.changes, remembered: records.remembered(device.remembered.connected), answer: kept }
  }

/**
 * Rule Y10, which is applied with the last answer of a pull alone: every record that the account does not
 * name among its live ones is what `notInLive` makes of it. Gives the cursor to store: the answer's, or
 * none when the account names a live record that the device does not hold, so that the next pull is a
 * complete one. A record that is stored in a form this version cannot read is held.
 */
function afterTheLast(records: ReturnType<typeof working>, { live, cursor }: LastPull, unreadable: ReadonlySet<string>): number | undefined {
  const names = new Set(live.map(([kind, id]) => nameOf({ kind, id })))
  for (const record of records.all()) if (!names.has(nameOf(record))) records.put(record, notInLive(record))
  const missing = [...names].some((name) => !records.holds(name) && !unreadable.has(name))
  return missing ? undefined : cursor
}

/**
 * What one answer to a pull makes of the records (rules Y9 to Y11), stored together with its cursor: the
 * cursor is never stored without everything the answer holds. A part is stored like the last answer, but
 * only the last one says which records the account still has. Storing the same answer again changes
 * nothing. Gives back whether it was stored: it is not when the device is no longer connected to the
 * account (rule Y15).
 */
export const receiving =
  (account: string, pulled: PullAnswer): DeviceStep<boolean> =>
  (device) => {
    const connected = connectedTo(account, device)
    if (!connected) return { changes: [], answer: false }
    const records = working(device)
    for (const changed of pulled.changed) records.put(changed, receive(records.at(changed), changed, records.next()))
    const cursor = pulled.more ? pulled.cursor : afterTheLast(records, pulled, device.unreadable)
    const { cursor: _before, ...rest } = connected
    return { changes: records.changes, remembered: records.remembered({ ...rest, ...(cursor !== undefined && { cursor }) }), answer: true }
  }
