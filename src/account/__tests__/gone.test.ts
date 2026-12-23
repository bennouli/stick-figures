import { describe, expect, it } from 'vitest'
import type { Connected, Session } from '../../store/device'
import { type Held, nameOf } from '../../store/held'
import { type DeviceRecord, forget } from '../../store/record'
import { dataGone } from '../gone'

// Whether an account's data has gone from the device, by what a tab sees of the device before and after.

const annas = (session: Session = 'holds'): Connected => ({ account: 'anna', email: 'anna@example.com', session })
const ANNA_AGAIN: Connected = { account: 'anna-2', email: 'anna@example.com', session: 'holds' }
const bens: Connected = { account: 'ben', email: 'ben@example.com', session: 'holds' }

const fill: DeviceRecord = { kind: 'exercise', id: 'a', arrival: 1, state: 'synced', doc: { title: 'My fill' }, savedAt: 1, base: 3 }
const warmUp: DeviceRecord = { ...fill, kind: 'routine', id: 'r' }
const settings: DeviceRecord = { ...fill, kind: 'settings', id: 'user' }
const deleted: DeviceRecord = { ...fill, id: 'b', state: 'unsent', doc: null }
const madeSince: DeviceRecord = { ...fill, id: 'c', state: 'unsent', base: null }
const holding = (...records: DeviceRecord[]): Held => new Map(records.map((record) => [nameOf(record), record]))
const forgotten = (...records: DeviceRecord[]) => holding(...records.flatMap((record) => forget(record) ?? []))

describe('whether an account’s data has gone from the device', () => {
  it.each<[string, Parameters<typeof dataGone>[0], Parameters<typeof dataGone>[1], boolean]>([
    ['A14: it was removed', { connected: annas(), held: holding(fill, settings) }, { held: holding() }, true],
    ['A14: it was removed, and something new was made before the tab looked again', { connected: annas(), held: holding(fill) }, { held: holding(madeSince) }, true],
    ['A14: it was removed, and somebody changed the settings since', { connected: annas(), held: holding(fill, settings) }, { held: holding(settings) }, true],
    ['A14: another account took the device over', { connected: annas({ waiting: { id: 'ben', email: 'ben@example.com' } }), held: holding(fill) }, { connected: bens, held: holding() }, true],
    ['A14: the user signed out of an account that held nothing', { connected: annas(), held: holding() }, { held: holding() }, true],
    ['A14: the user signed out of an account that held the settings only', { connected: annas(), held: holding(settings) }, { held: holding() }, true],
    ['A17: the account was deleted', { connected: annas('asked'), held: holding(fill, settings) }, { held: forgotten(fill, settings) }, false],
    ['A17: the account was deleted, and the tab looks only now', { connected: annas(), held: holding(fill, deleted) }, { held: forgotten(fill, deleted) }, false],
    ['A17: an account that held a routine only was deleted, and the tab looks only now', { connected: annas(), held: holding(warmUp) }, { held: forgotten(warmUp) }, false],
    ['A17: an account that held nothing was deleted', { connected: annas('asked'), held: holding() }, { held: holding() }, false],
    ['A17: an account whose last exercise was deleted before it was deleted itself', { connected: annas('asked'), held: holding(deleted) }, { held: forgotten(deleted) }, false],
    ['A18: the address was signed in to its next account', { connected: annas('ended'), held: holding(fill) }, { connected: ANNA_AGAIN, held: forgotten(fill) }, false],
    ['A18: the address was signed in to its next account, and the device held nothing', { connected: annas('ended'), held: holding() }, { connected: ANNA_AGAIN, held: holding() }, false],
    ['A17: the account was deleted and somebody else signed in before the tab looked again', { connected: annas(), held: holding(fill) }, { connected: bens, held: forgotten(fill) }, false],
    ['A14: nobody was signed in, and somebody signs in', { held: holding() }, { connected: annas(), held: holding() }, false],
    ['A8: the session ended', { connected: annas(), held: holding(fill) }, { connected: annas('ended'), held: holding(fill) }, false],
    ['Y5: the account’s last exercise was deleted elsewhere', { connected: annas(), held: holding(fill) }, { connected: annas(), held: holding() }, false],
  ])('%s', (_, before, after, gone) => {
    expect(dataGone(before, after)).toBe(gone)
  })
})
