import { describe, expect, it } from 'vitest'
import { freshIds } from '../../account/freshIds'
import { ARRIVAL } from '../../store/database'
import { ACCOUNT, connecting, forgettingAccount, REMOVALS, removingAccountData } from '../../store/device'
import { contentsOf, removing, saving } from '../../store/held'
import type { DeviceRecord, RecordKey } from '../../store/record'
import { standInServer, unreliable } from '../../test/standInServer'
import { accountOf, connectedTo, pulls, pushes, signedIn, withSession } from '../../test/sync'
import { create, deletion, edit, pull, push } from '../../test/sync.contract'
import { inIndexedDB } from '../../test/tabs'
import { runOnce } from '../run'
import { receiving, sending } from '../steps'

// One device and two accounts on one server: what the device holds of one account never reaches the other.
// Whose the device's records are is said by the account it is connected to, and by nothing else, so the
// device is connected to another account only once it holds nothing of the first.

const exercise = (id: string): RecordKey => ({ kind: 'exercise', id })
const own = (id: string, title = id) => ({ exercise: { id, title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } })
const synced = { ended: 'synced', kept: [] }
const nothing = { changed: [], live: [] }

/** Two accounts on one server. The app's device is connected to the first, and has a line with the session of the second. */
async function annaThenBen() {
  const server = standInServer()
  const [anna, ben] = [await server.signInToNewAccount(), await server.signInToNewAccount()]
  return { anna, ben, ...(await signedIn(anna)), bensLine: unreliable(ben) }
}

/** The same, with what a device can hold of an account: a synced record, an unsent one, one whose answer was lost, and a swapped one. */
async function holdingAnnasData() {
  const device = await annaThenBen()
  const { anna, line, sync, save, store } = device
  save(exercise('swapped'), own('swapped'))
  await sync()
  await push(anna, [edit('exercise', 'swapped', 1, own('swapped', 'edited elsewhere'))])
  save(exercise('swapped'), own('swapped', 'edited here'), 2000)
  save(exercise('synced'), own('synced'))
  await sync()
  save(exercise('on its way'), own('on its way'))
  line.loseNextAnswer()
  await sync()
  save(exercise('unsent'), own('unsent'))
  await store.settled()
  return device
}

/**
 * What IndexedDB holds of an account on a device that names none: nothing, if the store keeps its promise.
 * That is everything the device remembers beside its two counters, of arrivals and of removals (a cursor, an
 * address, a word about a session, an account that waits), and every record that is not an unsent one made from nothing
 * with nothing on its way.
 */
async function tracesOfAnAccount() {
  const { records, meta } = await inIndexedDB()
  if (meta.has(ACCOUNT)) return `connected to ${String(meta.get(ACCOUNT))}`
  const ofAnAccount = records.filter((stored) => {
    const record = stored as { state?: unknown; base?: unknown }
    return record.state !== 'unsent' || record.base !== null || 'sent' in record
  })
  return [...[...meta.keys()].filter((name) => name !== ARRIVAL && name !== REMOVALS).map((name) => `${name} in meta`), ...ofAnAccount]
}

describe('a device that holds the data of one account, and another account', () => {
  it('the device in these tests holds everything a device can hold of an account', async () => {
    const { store } = await holdingAnnasData()
    expect([...store.records().values()].map(({ id, state }) => [id, state])).toEqual([
      ['on its way', 'unsent'],
      ['swapped', 'swapped'],
      ['synced', 'synced'],
      ['unsent', 'unsent'],
    ])
    expect(store.records().get('exercise/on its way')).toHaveProperty('sent')
  })

  it('A10: connecting to another account while the device holds the data of one changes nothing and sends nothing', async () => {
    const { ben, store, bensLine, line } = await holdingAnnasData()
    const [before, sentBefore] = [await inIndexedDB(), line.requests.length]

    expect(await store.carryOut(connecting(accountOf(ben)))).toBe('holds-another')

    expect(await inIndexedDB()).toEqual(before)
    expect([line.requests.length, bensLine.requests]).toEqual([sentBefore, []])
    expect(await pull(ben)).toMatchObject(nothing)
  })

  it('S18: a run of that device over the other account’s session is still the first account’s run, which the server refuses: the other account gets nothing, and no record is compared with what it has', async () => {
    const { anna, ben, store, bensLine, connected } = await holdingAnnasData()
    await store.carryOut(connecting(accountOf(ben)))
    const before = await connected()

    expect(await runOnce(store, bensLine)).toEqual({ ended: 'wrong-account', kept: [] })

    expect(bensLine.requests).toEqual([{ push: expect.objectContaining({ account: anna.account }) }])
    expect(await pull(ben)).toMatchObject(nothing)
    expect([...store.records().values()].map(({ id, state }) => [id, state])).toEqual([
      ['on its way', 'unsent'],
      ['swapped', 'swapped'],
      ['synced', 'synced'],
      ['unsent', 'unsent'],
    ])
    expect(await connected()).toEqual(before)
  })

  it('A14: once the first account’s data is removed and the device is connected to the other, that account receives none of the first one’s records, sent or unsent', async () => {
    const { anna, ben, store, bensLine } = await holdingAnnasData()

    await store.carryOut(removingAccountData)
    expect(await store.carryOut(connecting(accountOf(ben)))).toBe('connected')
    expect(await runOnce(store, bensLine)).toEqual(synced)

    expect(pushes(bensLine)).toEqual([])
    expect(pulls(bensLine)).toEqual([undefined])
    expect(await pull(ben)).toMatchObject(nothing)
    expect((await inIndexedDB()).records).toEqual([])
    // The first account keeps what reached it, and never gets what did not.
    expect((await pull(anna)).live).toEqual([
      ['exercise', 'on its way'],
      ['exercise', 'swapped'],
      ['exercise', 'synced'],
    ])
  })

  it('Y15: the answer to a push that was on its way when the account’s data was removed changes nothing', async () => {
    const { line, sync, save, store, connected } = await annaThenBen()
    save(exercise('a'), own('a'))
    line.whileOnItsWay(() => store.carryOut(removingAccountData))

    expect(await sync()).toEqual({ ended: 'not-connected', kept: [] })

    expect((await inIndexedDB()).records).toEqual([])
    expect(await connected()).toBeUndefined()
    // The run ends there: it does not go on to receive.
    expect(line.requests).toHaveLength(1)
  })

  it('Y15: the answer to a push that was on its way for one account changes nothing on a device that is connected to another by then, also when that device holds a record of the same id', async () => {
    const { ben, line, sync, held, save, store, connected } = await annaThenBen()
    save(exercise('a'), own('a'))
    line.whileOnItsWay(async () => {
      await store.carryOut(removingAccountData)
      await store.carryOut(connecting(accountOf(ben)))
      store.change(saving(exercise('a'), own('a', 'made after the first account'), null, 3000))
      await store.settled()
    })

    expect(await sync()).toEqual({ ended: 'not-connected', kept: [] })

    expect(await held(exercise('a'))).toEqual({ ...exercise('a'), arrival: 0, state: 'unsent', doc: own('a', 'made after the first account'), savedAt: 3000, base: null })
    expect(await connected()).toEqual(connectedTo(ben.account))
    expect(line.requests).toHaveLength(1)
    expect(await pull(ben)).toMatchObject(nothing)
  })

  it('Y15: what a pull answers, and its cursor, are not stored once the account’s data was removed', async () => {
    const { anna, line, sync, store, connected } = await annaThenBen()
    await push(anna, [create('exercise', 'a', own('a'))])
    line.whileOnItsWay(() => store.carryOut(removingAccountData))

    expect(await sync()).toEqual({ ended: 'not-connected', kept: [] })

    expect((await inIndexedDB()).records).toEqual([])
    expect(await connected()).toBeUndefined()
  })

  it('Y15: what a pull answers for one account is not stored on a device that is connected to another by then, and that account has no cursor', async () => {
    const { anna, ben, line, sync, store, connected } = await annaThenBen()
    await push(anna, [create('exercise', 'a', own('a'))])
    line.whileOnItsWay(async () => {
      await store.carryOut(removingAccountData)
      await store.carryOut(connecting(accountOf(ben)))
    })

    expect(await sync()).toEqual({ ended: 'not-connected', kept: [] })

    expect((await inIndexedDB()).records).toEqual([])
    expect(await connected()).toEqual(connectedTo(ben.account))
  })

  /** The state a record is in, as far as forgetting its account tells one from another. */
  function stateOf(record: DeviceRecord) {
    if (record.state === 'synced') return 'synced'
    if (record.state === 'swapped') return record.account?.doc ? 'swapped' : 'swapped with no account’s version'
    return `${record.doc === null ? 'delete' : 'unsent'}${record.sent ? ', on its way' : ''}${record.rejected ? ', rejected' : ''}`
  }

  /** The device of `holdingAnnasData` with a record in every state that one of an account's can be in. */
  async function holdingEveryState() {
    const device = await holdingAnnasData()
    const { anna, line, save, store, sync } = device
    for (const id of ['deleted', 'deleted, on its way', 'deleted elsewhere', 'edited, on its way', 'edited']) save(exercise(id), own(id))
    await sync()
    await push(anna, [deletion('exercise', 'deleted elsewhere', (await pull(anna)).cursor)])
    save(exercise('deleted elsewhere'), own('deleted elsewhere', 'edited here'), 2000)
    save(exercise('too large'), { ...own('too large'), source: { editor: 'sheet', doc: 'x'.repeat(300_000) } })
    await sync()
    store.change(removing(exercise('deleted, on its way'), 3000))
    save(exercise('edited, on its way'), own('edited, on its way', 'edited'), 3000)
    line.loseNextAnswer()
    await sync()
    store.change(removing(exercise('deleted'), 3000))
    save(exercise('edited'), own('edited', 'edited here'), 3000)
    await store.settled()
    return device
  }

  it('A17: a device that has forgotten its account holds nothing of it, whatever state its records were in: what they showed and what was set aside stays, and goes to the next account as new', async () => {
    const { ben, store, bensLine } = await holdingEveryState()
    expect(new Set([...store.records().values()].map(stateOf))).toEqual(
      new Set(['synced', 'unsent', 'unsent, on its way', 'unsent, rejected', 'delete', 'delete, on its way', 'swapped', 'swapped with no account’s version']),
    )

    await store.carryOut(forgettingAccount(({ id }) => `${id}, set aside`))

    expect(await tracesOfAnAccount()).toEqual([])
    const kept = [
      ['deleted elsewhere', 'edited here'],
      ['edited', 'edited here'],
      ['edited, on its way', 'edited'],
      ['on its way', 'on its way'],
      ['swapped', 'edited elsewhere'],
      ['swapped, set aside', 'edited here'],
      ['synced', 'synced'],
      ['too large', 'too large'],
      ['unsent', 'unsent'],
    ]
    expect(contentsOf(store.records(), 'exercise').map(({ id, content }) => [id, content.exercise.title])).toEqual(kept)

    expect(await store.carryOut(connecting(accountOf(ben)))).toBe('connected')
    expect(await runOnce(store, bensLine)).toEqual(synced)
    expect((await pull(ben)).live.map(([, id]) => id)).toEqual(kept.map(([id]) => id).filter((id) => id !== 'too large'))
  })

  it('A14: a device that is connected to no account holds nothing of an account, whatever was done to it before', async () => {
    const server = standInServer()
    const [anna, ben] = [await server.signInToNewAccount(), await server.signInToNewAccount()]
    const { store, line, sync, save } = await signedIn(anna, undefined, false)
    const bensLine = unreliable(ben)
    const everything = async () => (await pull(anna)) as Parameters<typeof receiving>[1]
    /** Each thing that is done to the device, and whom it is connected to afterwards. */
    const done: Array<[what: string, does: () => unknown, then: string | never[]]> = [
      ['an exercise is saved without an account', () => save(exercise('own'), own('own')), []],
      ['a run is asked for', sync, []],
      ['an account’s data is removed where there is none', () => store.carryOut(removingAccountData), []],
      ['the device is connected to an account', () => store.carryOut(connecting(accountOf(anna))), `connected to ${anna.account}`],
      ['a run sends and receives', sync, `connected to ${anna.account}`],
      ['a record is swapped', async () => (await push(anna, [edit('exercise', 'own', 1, own('own', 'elsewhere'))]), save(exercise('own'), own('own', 'here'), 2000), sync()), `connected to ${anna.account}`],
      ['an answer is lost', () => (save(exercise('lost'), own('lost')), line.loseNextAnswer(), sync()), `connected to ${anna.account}`],
      ['another account is refused', () => store.carryOut(connecting(accountOf(ben))), `connected to ${anna.account}`],
      ['its session ends', () => store.carryOut(withSession('ended')), `connected to ${anna.account}`],
      ['a run is asked for after that', sync, `connected to ${anna.account}`],
      ['another account waits for the user’s answer', () => store.carryOut(withSession({ waiting: accountOf(ben) })), `connected to ${anna.account}`],
      ['the account is forgotten', () => store.carryOut(forgettingAccount(freshIds())), []],
      ['the device is connected to it again', () => store.carryOut(connecting(accountOf(anna))), `connected to ${anna.account}`],
      ['a run after that', sync, `connected to ${anna.account}`],
      ['the account’s data is removed', () => store.carryOut(removingAccountData), []],
      ['an answer to a pull of that account arrives late', async () => store.carryOut(receiving(anna.account, await everything())), []],
      ['a push for that account is put together late', () => store.carryOut(sending(anna.account, ['late'], new Set())), []],
      ['an editor that had opened a record of that account saves it', () => store.change(saving(exercise('own'), own('own', 'saved late'), { arrival: 1 }, 4000)), []],
      ['the device is connected to the other account', () => store.carryOut(connecting(accountOf(ben))), `connected to ${ben.account}`],
      ['a run adds what was made without an account to it', () => runOnce(store, bensLine), `connected to ${ben.account}`],
      ['that account’s data is removed', () => store.carryOut(removingAccountData), []],
    ]

    for (const [what, does, then] of done) {
      await does()
      await store.settled()
      expect([what, await tracesOfAnAccount()]).toEqual([what, then])
    }

    // What the other account got is the one record that was saved when the device held nothing of an account.
    expect((await pull(ben)).changed).toMatchObject([{ id: 'own', doc: own('own', 'saved late') }])
  })
})
