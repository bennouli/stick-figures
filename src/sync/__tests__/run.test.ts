import { describe, expect, it } from 'vitest'
import { ARRIVAL } from '../../store/database'
import { connecting, type Session } from '../../store/device'
import { deviceStore } from '../../store/deviceStore'
import { removing, saving } from '../../store/held'
import type { DeviceRecord, RecordKey } from '../../store/record'
import { standInServer, unreliable } from '../../test/standInServer'
import { accountOf, connectedTo, newAccount, pulls, pushes, signedIn, withSession } from '../../test/sync'
import { create, deletion, edit, exercises, filled, pull, push, type SyncServer } from '../../test/sync.contract'
import { inIndexedDB, storeAsItIs } from '../../test/tabs'
import { contentSize, MAX_LIVE_RECORDS, type Mutation, type PullAnswer } from '../protocol'
import { runOnce } from '../run'
import type { SyncRoutes } from '../server'

// One sync run against the device store, with the stand-in server behind a line that the test can break:
// what the device sends, what it stores and when, and what an answer makes of what it holds.

const exercise = (id: string): RecordKey => ({ kind: 'exercise', id })
const routine = (id: string): RecordKey => ({ kind: 'routine', id })
/** An exercise as the app stores it. */
const own = (id: string, title = id) => ({ exercise: { id, title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } })
const warmUp = (id: string, name = id) => ({ id, name, items: [] })
/** An exercise whose content is exactly so many bytes large. */
const ofBytes = (id: string, bytes: number) => own(id, 'x'.repeat(bytes - contentSize(own(id, ''))))
const synced = { ended: 'synced', kept: [] }

/** The app's device, signed in to a new account. */
const device = async () => {
  const account = await newAccount()
  return { account, ...(await signedIn(account)) }
}
/** The same on a server whose clock the test can move. */
const deviceOn = async (server: SyncServer) => {
  const account = await server.signInToNewAccount()
  return { server, account, ...(await signedIn(account)) }
}
/** What IndexedDB holds for a record at this moment. */
const storedNow = async (key: RecordKey) => (await inIndexedDB()).records.find((record) => (record as DeviceRecord).kind === key.kind && (record as DeviceRecord).id === key.id)

describe('sending', () => {
  it('Y4: a mutation is stored on the device before the request goes out, and is the one that is sent', async () => {
    const { line, save } = await device()
    save(exercise('a'), own('a'))
    let stored: unknown
    line.whileOnItsWay(async () => void (stored = await storedNow(exercise('a'))))

    await runOnce(deviceStore(), line)

    const [[sent]] = pushes(line)
    expect(sent).toEqual({ mutationId: expect.stringMatching(/^[0-9a-f]{32}$/), ...exercise('a'), base: null, doc: own('a'), savedAt: 1000 })
    expect(stored).toMatchObject({ state: 'unsent', sent })
  })

  it('Y5: once the server has answered ok the record is synced at that version, and the account holds it', async () => {
    const { account, sync, held, save } = await device()
    save(exercise('a'), own('a'))

    expect(await sync()).toEqual(synced)

    expect(await held(exercise('a'))).toEqual({ ...exercise('a'), arrival: 0, state: 'synced', doc: own('a'), savedAt: 1000, base: 1 })
    expect(await pull(account)).toMatchObject({ cursor: 1, changed: [{ id: 'a', version: 1, doc: own('a') }], live: [['exercise', 'a']] })
  })

  it('Y4: a mutation whose answer was lost goes out again unchanged at the next run, and is then answered', async () => {
    const { line, sync, held, save } = await device()
    save(exercise('a'), own('a'))
    line.loseNextAnswer()

    expect(await sync()).toEqual({ ended: 'no-answer', kept: [] })
    expect(await held(exercise('a'))).toMatchObject({ state: 'unsent', sent: pushes(line)[0][0] })
    await sync()

    expect(pushes(line)[1]).toEqual(pushes(line)[0])
    expect(await held(exercise('a'))).toMatchObject({ state: 'synced', base: 1 })
  })

  it('Y4: saves made while a mutation is on its way wait, and go out as one mutation with the latest content after the answer', async () => {
    const { line, sync, held, save } = await device()
    save(exercise('a'), own('a', 'first'))
    line.whileOnItsWay(() => {
      save(exercise('a'), own('a', 'second'), 2000)
      save(exercise('a'), own('a', 'third'), 3000)
    })

    expect(await sync()).toEqual(synced)

    expect(pushes(line)).toMatchObject([[{ base: null, doc: own('a', 'first') }], [{ base: 1, doc: own('a', 'third'), savedAt: 3000 }]])
    expect(await held(exercise('a'))).toMatchObject({ state: 'synced', doc: own('a', 'third'), base: 2 })
  })

  it('Y16: exercises are sent before routines, whatever their ids, and the settings and Keep running after them', async () => {
    const { line, sync, save } = await device()
    save({ kind: 'routine-prefs', id: 'a' }, { keepRunning: false })
    save({ kind: 'settings', id: 'user' }, { autofill: false, voices: 'single' })
    save(routine('a'), warmUp('a'))
    save(exercise('z'), own('z'))
    save(exercise('b'), own('b'))

    await sync()

    expect(pushes(line).map((mutations) => mutations.map(({ kind, id }) => `${kind}/${id}`))).toEqual([['exercise/b', 'exercise/z', 'routine/a', 'settings/user', 'routine-prefs/a']])
  })

  it('Y16: a run sends at most 50 mutations in one request, as many requests as it needs, and then receives', async () => {
    const { line, sync, save, store } = await device()
    for (const id of exercises(120)) save(exercise(id), own(id))
    save(routine('a'), warmUp('a'))

    expect(await sync()).toEqual(synced)

    expect(pushes(line).map((mutations) => mutations.length)).toEqual([50, 50, 21])
    expect(pushes(line)[2].at(-1)).toMatchObject({ kind: 'routine' })
    // What it receives is everything, its own records too: the device has no cursor yet.
    expect(line.requests.map((request) => Object.keys(request)[0])).toEqual(['push', 'push', 'push', 'pull', 'pull', 'pull'])
    expect([...store.records().values()].every((record) => record.state === 'synced')).toBe(true)
  })

  it('Y16: a request holds at most 1 MB of contents: the mutation that would take it past that waits for the next request', async () => {
    const { line, sync, save } = await device()
    // Four of 256 KB are exactly 1 MB. The fifth record does not fit, and neither does the small one after it: the order holds.
    for (const id of ['a', 'b', 'c', 'd', 'e']) save(exercise(id), ofBytes(id, 256 * 1024))
    save(exercise('f'), own('f'))

    expect(await sync()).toEqual(synced)

    expect(pushes(line).map((mutations) => mutations.map(({ id }) => id))).toEqual([
      ['a', 'b', 'c', 'd'],
      ['e', 'f'],
    ])
  })

  it('Y16: a delete has no content: it travels with contents that fill a request to the last byte', async () => {
    const { line, sync, save, store } = await device()
    save(exercise('z'), own('z'))
    await sync()
    store.change(removing(exercise('z'), 2000))
    for (const id of ['a', 'b', 'c', 'd']) save(exercise(id), ofBytes(id, 256 * 1024))

    expect(await sync()).toEqual(synced)

    expect(pushes(line).map((mutations) => mutations.map(({ id }) => id))).toEqual([['z'], ['a', 'b', 'c', 'd', 'z']])
  })

  it('Y16: within a kind the records are sent in the order of their ids, whenever they were saved', async () => {
    const { line, sync, save } = await device()
    for (const id of ['c', 'a', 'b']) save(exercise(id), own(id))
    for (const id of ['z', 'y']) save(routine(id), warmUp(id))

    expect(await sync()).toEqual(synced)

    expect(pushes(line).map((mutations) => mutations.map(({ id }) => id))).toEqual([['a', 'b', 'c', 'y', 'z']])
  })

  it('Y16: a mutation whose content alone is larger than a request holds travels in a request of its own', async () => {
    const { line, sync, save, store } = await device()
    save(exercise('a'), own('a'))
    save(exercise('c'), own('c'))
    // No device makes such a mutation today. One that was made under a larger limit is still on its way.
    const large: Mutation = { mutationId: 'made-before', ...exercise('b'), base: null, doc: ofBytes('b', 1024 * 1024 + 1), savedAt: 500 }
    store.change(() => [[exercise('b'), { ...exercise('b'), arrival: 0, state: 'unsent', doc: large.doc, savedAt: 500, base: null, sent: large }]])

    await sync()

    expect(pushes(line).map((mutations) => mutations.map(({ id }) => id))).toEqual([['a'], ['b'], ['c']])
  })

  it('Y8: a content over the limit is never sent: the record is marked as too large on the device, and the others go out', async () => {
    const { line, sync, held, save } = await device()
    save(exercise('a'), ofBytes('a', 256 * 1024 + 1))
    save(exercise('b'), own('b'))

    expect(await sync()).toEqual(synced)

    expect(pushes(line).map((mutations) => mutations.map(({ id }) => id))).toEqual([['b']])
    expect(await held(exercise('a'))).toMatchObject({ state: 'unsent', rejected: 'too-large' })
    expect(await held(exercise('a'))).not.toHaveProperty('sent')
  })

  it('Y8: a record the server rejects stays unsent and says why, and is not sent again until it is saved again', async () => {
    const { line, held, save, store } = await device()
    /** A server that takes nothing: it rejects every mutation as invalid. */
    const refusing: SyncRoutes = { pull: line.pull, push: async (body) => ((await line.push(body)), { ok: true, value: { answers: body.mutations.map(() => ({ status: 'rejected', reason: 'invalid' })) } }) }
    save(exercise('a'), own('a'))

    expect(await runOnce(store, refusing)).toEqual(synced)
    expect(await held(exercise('a'))).toEqual({ ...exercise('a'), arrival: 0, state: 'unsent', doc: own('a'), savedAt: 1000, base: null, rejected: 'invalid' })
    await runOnce(store, refusing)
    expect(pushes(line)).toHaveLength(1)

    save(exercise('a'), own('a', 'saved again'), 2000)
    await runOnce(store, refusing)
    expect(pushes(line)).toHaveLength(2)
    expect(pushes(line)[1][0].mutationId).not.toBe(pushes(line)[0][0].mutationId)
  })

  it('Y8: a record whose id no server takes is marked as invalid on the device and never sent, and stays readable', async () => {
    const { line, sync, held, save } = await device()
    const key = exercise('x'.repeat(129))
    save(key, own('a'))

    expect(await sync()).toEqual(synced)

    expect(pushes(line)).toEqual([])
    expect(await held(key)).toMatchObject({ state: 'unsent', doc: own('a'), rejected: 'invalid' })
  })

  it('Y8: a record that a full account rejects is tried once in a run, and again at every run until the account takes it', async () => {
    const { account, line, sync, held, save } = await device()
    const others = await filled(account, MAX_LIVE_RECORDS)
    save(routine('one-too-many'), warmUp('one-too-many'))

    await sync()
    expect(await held(routine('one-too-many'))).toMatchObject({ state: 'unsent', rejected: 'account-full' })
    expect(pushes(line)).toHaveLength(1)
    await sync()
    expect(pushes(line)).toHaveLength(2)
    expect(await held(routine('one-too-many'))).toMatchObject({ state: 'unsent', rejected: 'account-full' })

    const [gone] = exercises(1)
    await push(account, [deletion('exercise', gone, others.get(gone)?.version ?? Number.NaN)])
    await sync()
    expect(await held(routine('one-too-many'))).toMatchObject({ state: 'synced' })
  })

  it('D10: a record whose content this version of the app cannot read is not sent, and stays as it is', async () => {
    const { line, sync, held, save } = await device()
    save(exercise('a'), { exercise: 'in a shape from a newer version' })
    save(exercise('b'), own('b'))

    await sync()

    expect(pushes(line).map((mutations) => mutations.map(({ id }) => id))).toEqual([['b']])
    expect(await held(exercise('a'))).toEqual({ ...exercise('a'), arrival: 0, state: 'unsent', doc: { exercise: 'in a shape from a newer version' }, savedAt: 1000, base: null })
  })

  it('Y16: a device with nothing to send sends no push, and receives', async () => {
    const { line, sync } = await device()

    expect(await sync()).toEqual(synced)

    expect(line.requests).toEqual([{ pull: { account: 'account-1' } }])
  })

  it('Y6: a delete that is dropped is handed to whoever asked for the run, and the account’s version is shown under a new arrival', async () => {
    const { account, sync, held, save, store } = await device()
    save(exercise('a'), own('a'))
    await sync()
    await push(account, [edit('exercise', 'a', 1, own('a', 'edited elsewhere'))])
    store.change(removing(exercise('a'), 2000))

    expect(await sync()).toEqual({ ended: 'synced', kept: [exercise('a')] })

    expect(await held(exercise('a'))).toMatchObject({ state: 'synced', doc: own('a', 'edited elsewhere'), base: 2, arrival: 1 })
    expect((await inIndexedDB()).meta.get(ARRIVAL)).toBe(1)
  })

  it('Y6: an edit against an edit makes a swap on the device, under a new arrival, and leaves the account as it is', async () => {
    const { account, sync, held, save } = await device()
    save(exercise('a'), own('a'))
    await sync()
    const theirs = edit('exercise', 'a', 1, own('a', 'edited elsewhere'))
    await push(account, [theirs])
    save(exercise('a'), own('a', 'edited here'), 2000)

    expect(await sync()).toEqual(synced)

    expect(await held(exercise('a'))).toEqual({
      ...exercise('a'),
      arrival: 1,
      state: 'swapped',
      account: { version: 2, doc: own('a', 'edited elsewhere'), savedAt: theirs.savedAt },
      swap: { doc: own('a', 'edited here'), savedAt: 2000 },
    })
    expect((await pull(account)).changed).toMatchObject([{ version: 2, doc: own('a', 'edited elsewhere') }])
  })
})

describe('receiving', () => {
  it('Y9: a record the device does not hold is added as synced, each under a new arrival number, and the cursor is stored', async () => {
    const { account, sync, held, connected } = await device()
    const [a, b] = [create('exercise', 'a', own('a')), create('routine', 'r', warmUp('r'))]
    await push(account, [a])
    await push(account, [b])

    expect(await sync()).toEqual(synced)

    expect(await held(exercise('a'))).toEqual({ ...exercise('a'), arrival: 1, state: 'synced', doc: own('a'), savedAt: a.savedAt, base: 1 })
    expect(await held(routine('r'))).toEqual({ ...routine('r'), arrival: 2, state: 'synced', doc: warmUp('r'), savedAt: b.savedAt, base: 2 })
    expect((await inIndexedDB()).meta.get(ARRIVAL)).toBe(2)
    expect(await connected()).toEqual(connectedTo(account.account, 2))
  })

  it('Y9: a synced record is replaced by the account’s newer version and removed by a deleted one, and the next pull asks from the cursor', async () => {
    const { account, line, sync, held, save } = await device()
    save(exercise('a'), own('a'))
    save(exercise('b'), own('b'))
    await sync()
    await push(account, [edit('exercise', 'a', 1, own('a', 'edited elsewhere')), deletion('exercise', 'b', 1)])

    await sync()

    expect(pulls(line)).toEqual([undefined, 1])
    expect(await held(exercise('a'))).toMatchObject({ state: 'synced', doc: own('a', 'edited elsewhere'), base: 2, arrival: 1 })
    expect(await held(exercise('b'))).toBeUndefined()
  })

  it('Y9: an unsent record is left as it is by a version that arrives: the next send decides', async () => {
    const { account, line, sync, held, save } = await device()
    save(exercise('a'), own('a'))
    await sync()
    await push(account, [edit('exercise', 'a', 1, own('a', 'edited elsewhere'))])
    // The run has nothing to send, so its one request is the pull. The save lands while that is on its way.
    line.whileOnItsWay(() => save(exercise('a'), own('a', 'edited here'), 2000))

    expect(await sync()).toEqual(synced)

    expect(await held(exercise('a'))).toEqual({ ...exercise('a'), arrival: 0, state: 'unsent', doc: own('a', 'edited here'), savedAt: 2000, base: 1 })
  })

  it('Y11: a pull that comes in parts is stored part by part, each with its cursor, and pulled on at once until there is no more', async () => {
    const { account, line, sync, store, connected } = await device()
    await filled(account, 120)

    expect(await sync()).toEqual(synced)

    expect(pulls(line)).toEqual([undefined, 1, 2])
    expect(store.records().size).toBe(120)
    expect(await connected()).toEqual(connectedTo(account.account, 3))
  })

  it('Y11: a run that is cut off between two parts has stored the first with its cursor, and the next run goes on from there', async () => {
    const { account, line, sync, store, connected } = await device()
    await filled(account, 120)
    line.cutAfter(1)

    expect(await sync()).toEqual({ ended: 'no-answer', kept: [] })
    expect(store.records().size).toBe(50)
    expect(await connected()).toEqual(connectedTo(account.account, 1))

    line.mend()
    await sync()
    expect(pulls(line)).toEqual([undefined, 1, 1, 2])
    expect(store.records().size).toBe(120)
  })

  it('Y11: an answer that is stored again, because the run was cut off before its cursor was, changes nothing', async () => {
    const { account, sync, store, connected } = await device()
    await push(account, [create('exercise', 'a', own('a'))])
    await sync()
    const before = [...store.records().values()]

    // The same pull again, as after a cut: the cursor is put back to where the pull started.
    await store.carryOut(({ remembered }) => ({ changes: [], remembered: { ...remembered, connected: connectedTo(account.account) }, answer: undefined }))
    await sync()

    expect([...store.records().values()]).toEqual(before)
    expect(await connected()).toEqual(connectedTo(account.account, 1))
  })

  it('Y10: a part of a pull names no live records, and removes nothing: only the last answer says what the account no longer has', async () => {
    const { account, line, sync, held, save } = await device()
    save(exercise('mine'), own('mine'))
    await sync()
    await filled(account, 120)
    // One request gets through: the first part, which names no live records.
    line.cutAfter(1)

    await sync()

    expect(await held(exercise('mine'))).toMatchObject({ state: 'synced' })
  })

  it('Y10: a synced record that the account no longer names among its live ones is removed', async () => {
    const { server, account, sync, held, save } = await deviceOn(standInServer())
    save(exercise('a'), own('a'))
    save(exercise('b'), own('b'))
    await sync()
    await push(account, [deletion('exercise', 'a', 1)])
    // The device is away for so long that the server has forgotten the deleted record.
    await server.letDaysPass(31)

    expect(await sync()).toEqual(synced)

    expect(await held(exercise('a'))).toBeUndefined()
    expect(await held(exercise('b'))).toMatchObject({ state: 'synced' })
  })

  it('Y10: a record with a change of this device’s that the account does not name is left: the next send decides', async () => {
    const { line, sync, held, save } = await device()
    // Saved while the pull is on its way: the account never had it, and its answer does not name it.
    line.whileOnItsWay(() => save(exercise('new'), own('new')))

    await sync()

    expect(await held(exercise('new'))).toMatchObject({ state: 'unsent', base: null })
  })

  it('Y10: a swapped record that the account no longer names loses its account’s version and stays, as a swap with none', async () => {
    const { server, account, sync, held, save } = await deviceOn(standInServer())
    save(exercise('a'), own('a'))
    await sync()
    await push(account, [edit('exercise', 'a', 1, own('a', 'edited elsewhere'))])
    save(exercise('a'), own('a', 'edited here'), 2000)
    await sync()
    expect(await held(exercise('a'))).toMatchObject({ state: 'swapped', account: { version: 2 } })
    await push(account, [deletion('exercise', 'a', 2)])
    await server.letDaysPass(31)

    await sync()

    expect(await held(exercise('a'))).toEqual({ ...exercise('a'), arrival: 1, state: 'swapped', account: null, swap: { doc: own('a', 'edited here'), savedAt: 2000 } })
  })

  it('Y10: a live record that the device does not hold makes the next pull a complete one, which brings it', async () => {
    const { account, line, sync, held, save, store, connected } = await device()
    save(exercise('a'), own('a'))
    await sync()
    // The device has lost the record, and its cursor is past the record's version.
    store.change(() => [[exercise('a'), undefined]])

    await sync()
    expect(await held(exercise('a'))).toBeUndefined()
    expect(await connected()).toEqual(connectedTo(account.account))

    await sync()
    expect(pulls(line)).toEqual([undefined, 1, undefined])
    expect(await held(exercise('a'))).toMatchObject({ state: 'synced', base: 1 })
    expect(await connected()).toEqual(connectedTo(account.account, 1))
  })

  it('Y10: a live record that is stored in a form this version cannot read counts as held: it forces no complete pull', async () => {
    const { account, line, sync, connected } = await device()
    await push(account, [create('exercise', 'a', own('a'))])
    await storeAsItIs({ ...exercise('a'), arrival: 4, state: 'from-a-newer-version' })

    await sync()
    await sync()
    await sync()

    expect(pulls(line)).toEqual([undefined, 1, 1])
    expect(await connected()).toEqual(connectedTo(account.account, 1))
    expect(await storedNow(exercise('a'))).toEqual({ ...exercise('a'), arrival: 4, state: 'from-a-newer-version' })
  })
})

describe('when it does not work', () => {
  const failures = ['no-answer', 'too-many', 'server-error', 'wrong-account', 'not-signed-in', 'auth-not-configured'] as const

  it.each(failures)('Y13: a push that comes back with %s ends the run and says so, nothing is lost, and nothing is received', async (failure) => {
    const { line, sync, held, save, connected } = await device()
    save(exercise('a'), own('a'))
    line.answerNext(failure)

    expect(await sync()).toEqual({ ended: failure, kept: [] })

    expect(await held(exercise('a'))).toMatchObject({ state: 'unsent', doc: own('a'), base: null })
    expect(line.requests).toHaveLength(1)
    expect(await connected()).toEqual(connectedTo('account-1'))
    // The next trigger tries again, and gets through.
    expect(await sync()).toEqual(synced)
    expect(await held(exercise('a'))).toMatchObject({ state: 'synced' })
  })

  it.each(failures)('Y13: a pull that comes back with %s ends the run and says so: what was sent stays sent, and no cursor is stored', async (failure) => {
    const { account, line, sync, held, save, store, connected } = await device()
    await push(account, [create('exercise', 'theirs', own('theirs'))])
    save(exercise('mine'), own('mine'))
    line.whileOnItsWay(() => line.answerNext(failure))

    expect(await sync()).toEqual({ ended: failure, kept: [] })

    expect(await held(exercise('mine'))).toMatchObject({ state: 'synced' })
    expect(store.records().size).toBe(1)
    expect(await connected()).toEqual(connectedTo(account.account))
    expect(await sync()).toEqual(synced)
    expect(store.records().size).toBe(2)
  })

  it('Y13: without a network nothing is lost: the run ends before anything reaches the server, and the next one sends the same mutation', async () => {
    const { account, line, sync, held, save } = await device()
    save(exercise('a'), own('a'))
    line.cut()

    expect(await sync()).toEqual({ ended: 'no-answer', kept: [] })
    expect(await pull(account)).toEqual({ cursor: 0, changed: [], live: [] })
    expect(await held(exercise('a'))).toMatchObject({ state: 'unsent', sent: pushes(line)[0][0] })

    line.mend()
    expect(await sync()).toEqual(synced)
    expect(pushes(line)[1]).toEqual(pushes(line)[0])
  })

  it('Y13: a part of a pull that does not get on from where the pull started is no answer to work with: the run ends and stores nothing of it', async () => {
    const { account, store, connected } = await device()
    const stuck: PullAnswer = { more: true, cursor: 3, changed: [{ ...exercise('a'), version: 3, doc: own('a'), savedAt: 1 }], live: [] }
    const asked: unknown[] = []
    const server: SyncRoutes = {
      push: async () => ({ ok: false, error: 'no-answer' }),
      pull: async (query) => {
        asked.push(query.since)
        return { ok: true, value: stuck }
      },
    }
    await store.carryOut(({ remembered }) => ({ changes: [], remembered: { ...remembered, connected: connectedTo(account.account, 3) }, answer: undefined }))

    expect(await runOnce(store, server)).toEqual({ ended: 'no-answer', kept: [] })

    expect(asked).toEqual([3])
    expect(store.records().size).toBe(0)
    expect(await connected()).toEqual(connectedTo(account.account, 3))
  })
})

describe('a device that cannot sync', () => {
  it('Y3: a device that is connected to no account does not run: nothing is sent', async () => {
    const line = unreliable(await newAccount())
    deviceStore().change(saving(exercise('a'), own('a'), null, 1000))

    expect(await runOnce(deviceStore(), line)).toEqual({ ended: 'not-connected', kept: [] })

    expect(line.requests).toEqual([])
    expect((await inIndexedDB()).records).toEqual([{ ...exercise('a'), arrival: 0, state: 'unsent', doc: own('a'), savedAt: 1000, base: null }])
  })

  it.each<[string, Session]>([
    ['whose session has ended', 'ended'],
    ['on which another account waits for the user’s answer', { waiting: { id: 'account-2', email: 'account-2@example.com' } }],
  ])('Y3: a device %s does not run: nothing is sent, and nothing it holds changes', async (_, session) => {
    const { line, sync, save, store } = await device()
    save(exercise('a'), own('a'))
    await store.carryOut(withSession(session))
    const before = await inIndexedDB()

    expect(await sync()).toEqual({ ended: 'session-ended', kept: [] })

    expect(line.requests).toEqual([])
    expect(await inIndexedDB()).toEqual(before)
  })

  it('Y3: a session that ends while a push is on its way: its answer is still stored, and the run neither sends the next push nor receives', async () => {
    const { account, line, sync, save, held, store, connected } = await device()
    for (const id of exercises(51)) save(exercise(id), own(id))
    line.whileOnItsWay(() => store.carryOut(withSession('ended')))

    expect(await sync()).toEqual({ ended: 'session-ended', kept: [] })

    expect(line.requests.map((request) => Object.keys(request)[0])).toEqual(['push'])
    expect([...store.records().values()].map((record) => record.state).sort()).toEqual([...Array.from({ length: 50 }, () => 'synced'), 'unsent'])
    expect(await held(exercise(exercises(51)[50]))).toMatchObject({ state: 'unsent', base: null })
    expect(await connected()).toEqual(connectedTo(account.account, undefined, 'ended'))
  })

  it('Y3: a session that ends while a pull is on its way: what the pull answered is still stored, and the run does not ask for the rest', async () => {
    const { account, line, sync, store, connected } = await device()
    await filled(account, 120)
    line.whileOnItsWay(() => store.carryOut(withSession('ended')))

    expect(await sync()).toEqual({ ended: 'session-ended', kept: [] })

    expect(pulls(line)).toEqual([undefined])
    expect(store.records().size).toBe(50)
    expect(await connected()).toMatchObject({ session: 'ended', cursor: expect.any(Number) })
  })

  it('A9: a device whose session holds again runs again, and sends what waited', async () => {
    const { account, line, sync, save, store, held } = await device()
    save(exercise('a'), own('a'))
    await store.carryOut(withSession('ended'))
    await sync()

    await store.carryOut(connecting(accountOf(account)))

    expect(await sync()).toEqual(synced)
    expect(line.requests.map((request) => Object.keys(request)[0])).toEqual(['push', 'pull'])
    expect(await held(exercise('a'))).toMatchObject({ state: 'synced' })
  })

  it('D8: a device whose store runs from memory does not run: nothing could be stored', async () => {
    const { line, save, store } = await device()
    save(exercise('a'), own('a'))
    // IndexedDB cannot store a function: from here on the store runs from memory.
    store.change(() => [[exercise('b'), { ...exercise('b'), arrival: 0, state: 'unsent', doc: { play: () => {} }, savedAt: 1, base: null }]])
    await store.settled()
    expect(store.mode()).toBe('memory')

    expect(await runOnce(store, line)).toEqual({ ended: 'not-stored', kept: [] })

    expect(line.requests).toEqual([])
  })
})
