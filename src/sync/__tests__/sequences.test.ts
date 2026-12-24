import { describe, expect, it } from 'vitest'
import { type DeviceStore, deviceStore } from '../../store/deviceStore'
import { heldAt, removing, saving } from '../../store/held'
import { type DeviceRecord, type RecordKey, seen } from '../../store/record'
import { standInServer } from '../../test/standInServer'
import { pushes, signedIn } from '../../test/sync'
import { create, edit, pull, push, type SignedInDevice } from '../../test/sync.contract'
import { otherDevice } from '../../test/tabs'
import type { PushAnswers } from '../protocol'
import { runOnce } from '../run'
import type { Reply, SyncRoutes } from '../server'

// Whole sequences of saves and sync runs, on one device and on two, against one stand-in server: what the
// rules of the run add up to.

const exercise = (id: string): RecordKey => ({ kind: 'exercise', id })
const A = exercise('a')
const SETTINGS: RecordKey = { kind: 'settings', id: 'user' }
const own = (title: string) => ({ exercise: { id: 'a', title, tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } })
const synced = { ended: 'synced', kept: [] }
const unanswered = { ended: 'no-answer', kept: [] }

/** The app's device, signed in to a new account on a server whose clock the test can move. */
async function device() {
  const server = standInServer()
  const account = await server.signInToNewAccount()
  return { server, account, ...(await signedIn(account)) }
}
/** Another device of the same account: a browser of its own, which shares nothing with the first but the server. */
const secondDevice = async (account: SignedInDevice) => signedIn(account, await otherDevice())

/** Every state the record `key` goes through on a device from now on, in order. */
function statesOf(store: DeviceStore, key: RecordKey) {
  const states: string[] = []
  store.subscribe(() => states.push(heldAt(store.records(), key)?.state ?? 'gone'))
  return states
}
/** A line that notes what every push was answered with. */
function noting(line: SyncRoutes) {
  const answers: Array<Reply<PushAnswers>> = []
  const routes: SyncRoutes = { pull: line.pull, push: async (body) => answers[answers.push(await line.push(body)) - 1] }
  return { answers, routes }
}
/** What an editor remembers of a record when it opens it now. */
const opening = (store: DeviceStore, key: RecordKey) => seen(heldAt(store.records(), key))

describe('a lost answer is not a conflict', () => {
  it('1: a save is applied and its answer lost, and the user saves again: the first mutation is sent again and answered ok, and the second goes out made from that version', async () => {
    const { account, line, sync, save, held, store } = await device()
    const states = statesOf(store, A)
    save(A, own('first'))
    line.loseNextAnswer()
    expect(await sync()).toEqual(unanswered)
    save(A, own('second'), 2000)

    expect(await sync()).toEqual(synced)

    const [[first], [again], [second]] = pushes(line)
    expect(again).toEqual(first)
    expect(second).toMatchObject({ base: 1, doc: own('second') })
    expect(second.mutationId).not.toBe(first.mutationId)
    // The account's counter went on with the push that was sent again, so the second save is its third version.
    expect(await held(A)).toMatchObject({ state: 'synced', base: 3, doc: own('second') })
    expect(states).not.toContain('swapped')
    expect((await pull(account)).changed).toMatchObject([{ version: 3, doc: own('second') }])
  })

  it('2: a save is applied and its answer lost, and another device saves on top: the first device is answered ok with the version it made then, and then receives the newer one', async () => {
    const a = await device()
    const b = await secondDevice(a.account)
    const states = statesOf(a.store, A)
    a.save(A, own('from the first device'))
    a.line.loseNextAnswer()
    expect(await a.sync()).toEqual(unanswered)
    expect(await b.sync()).toEqual(synced)
    b.save(A, own('on top, from the second device'), 2000)
    expect(await b.sync()).toEqual(synced)
    // What the first device holds once its push is answered, while its pull is on its way.
    let afterItsPush: DeviceRecord | undefined
    a.line.whileOnItsWay(() => a.line.whileOnItsWay(async () => void (afterItsPush = await a.held(A))))

    expect(await a.sync()).toEqual(synced)

    expect(afterItsPush).toMatchObject({ state: 'synced', base: 1, doc: own('from the first device') })
    expect(await a.held(A)).toMatchObject({ state: 'synced', base: 2, doc: own('on top, from the second device') })
    expect(await b.held(A)).toMatchObject({ state: 'synced', base: 2 })
    expect(states).not.toContain('swapped')
  })

  it('3: a save is applied and its answer lost, the user saves again, and the device is offline for 40 days: the first mutation is answered conflict with its own content, which counts as ok, and the second goes out made from that version', async () => {
    const { server, account, line, save, held, store } = await device()
    const states = statesOf(store, A)
    save(A, own('first'))
    line.loseNextAnswer()
    expect(await runOnce(store, line)).toEqual(unanswered)
    save(A, own('second'), 2000)
    server.letDaysPass(40)
    const { answers, routes } = noting(line)

    expect(await runOnce(store, routes)).toEqual(synced)

    // The server has forgotten the mutation it applied: it sees a create of a record that the account has.
    expect(answers[0]).toMatchObject({ value: { answers: [{ status: 'conflict', current: { version: 1, doc: own('first') } }] } })
    expect(answers[1]).toMatchObject({ value: { answers: [{ status: 'ok', version: 3 }] } })
    expect(pushes(line)[2]).toMatchObject([{ base: 1, doc: own('second') }])
    expect(await held(A)).toMatchObject({ state: 'synced', base: 3, doc: own('second') })
    expect(states).not.toContain('swapped')
    expect((await pull(account)).changed).toMatchObject([{ version: 3, doc: own('second') }])
  })
})

describe('a save from an editor, with a pull between its opening and the save', () => {
  /** A device that holds the exercise as the account has it, at version 1. */
  async function holdingTheExercise() {
    const it = await device()
    await push(it.account, [create('exercise', 'a', own('as opened'))])
    await it.sync()
    return it
  }

  it('Y12: the record arrived anew meanwhile: the save is a swap, settled on the device, and the next run sends nothing for it', async () => {
    const { account, line, sync, held, store } = await holdingTheExercise()
    const opened = opening(store, A)
    await push(account, [edit('exercise', 'a', 1, own('edited elsewhere'))])
    await sync()
    const sent = pushes(line).length

    store.change(saving(A, own('from the editor'), opened, 3000))
    expect(await sync()).toEqual(synced)

    expect(await held(A)).toMatchObject({ state: 'swapped', account: { version: 2, doc: own('edited elsewhere') }, swap: { doc: own('from the editor'), savedAt: 3000 } })
    expect(pushes(line)).toHaveLength(sent)
    expect((await pull(account)).changed).toMatchObject([{ version: 2, doc: own('edited elsewhere') }])
  })

  it('Y12: a pull that brought nothing new for the record: the save is an unsent change made from the version that was opened, and the run sends it', async () => {
    const { account, sync, held, store } = await holdingTheExercise()
    const opened = opening(store, A)
    await push(account, [create('exercise', 'another', own('another'))])
    await sync()

    store.change(saving(A, own('from the editor'), opened, 3000))
    expect(await held(A)).toMatchObject({ state: 'unsent', base: 1 })
    expect(await sync()).toEqual(synced)

    expect(await held(A)).toMatchObject({ state: 'synced', base: 3, doc: own('from the editor') })
  })

  it('Y12: the editor had opened no record, and one arrived under the id meanwhile: that counts as differing, and the save is a swap', async () => {
    const { account, sync, held, store } = await device()
    const opened = opening(store, A)
    await push(account, [create('exercise', 'a', own('made elsewhere'))])
    await sync()

    store.change(saving(A, own('from the editor'), opened, 3000))

    expect(opened).toBeNull()
    expect(await held(A)).toMatchObject({ state: 'swapped', account: { version: 1, doc: own('made elsewhere') }, swap: { doc: own('from the editor') } })
  })

  it('Y12: the account deleted the record meanwhile: the save makes it anew, as a record the account never had, and the run adds it', async () => {
    const { account, line, sync, held, store } = await holdingTheExercise()
    const opened = opening(store, A)
    await push(account, [{ ...edit('exercise', 'a', 1, own('x')), doc: null }])
    await sync()
    expect(await held(A)).toBeUndefined()

    store.change(saving(A, own('from the editor'), opened, 3000))
    expect(await held(A)).toMatchObject({ state: 'unsent', base: null })
    expect(await sync()).toEqual(synced)

    expect(pushes(line).at(-1)).toMatchObject([{ base: null, doc: own('from the editor') }])
    expect(await held(A)).toMatchObject({ state: 'synced', base: 3, doc: own('from the editor') })
  })

  it('Y12: an ok to the editor’s own save changes no number: its next save is no conflict', async () => {
    const { sync, held, store } = await holdingTheExercise()
    const opened = opening(store, A)
    store.change(saving(A, own('first save'), opened, 3000))
    expect(await sync()).toEqual(synced)
    expect(await held(A)).toMatchObject({ state: 'synced', base: 2, arrival: opened?.arrival })

    // The editor remembers what it opened, and the run between its two saves has given the record no new arrival.
    store.change(saving(A, own('second save'), opened, 4000))

    expect(await held(A)).toMatchObject({ state: 'unsent', base: 2, doc: own('second save') })
  })

  it('Y17: a save without unsaved changes onto a synced record makes no unsent change and no version', async () => {
    const { account, line, sync, held, store } = await holdingTheExercise()
    const before = await held(A)
    const sent = pushes(line).length

    store.change(saving(A, own('as opened'), opening(store, A), 3000, false))
    expect(await sync()).toEqual(synced)

    expect(await held(A)).toBe(before)
    expect(pushes(line)).toHaveLength(sent)
    expect((await pull(account)).changed).toMatchObject([{ version: 1 }])
  })

  it('Y17: a save without unsaved changes onto a swapped record ends no swap, also across a run', async () => {
    const { account, sync, held, store } = await holdingTheExercise()
    const opened = opening(store, A)
    await push(account, [edit('exercise', 'a', 1, own('edited elsewhere'))])
    await sync()
    store.change(saving(A, own('from the editor'), opened, 3000))
    const swapped = await held(A)

    store.change(saving(A, own('edited elsewhere'), opening(store, A), 4000, false))
    expect(await sync()).toEqual(synced)

    expect(swapped?.state).toBe('swapped')
    expect(await held(A)).toEqual(swapped)
  })
})

describe('the first sign-in', () => {
  const mine = { autofill: false, voices: 'separate' }
  const theirs = { autofill: true, voices: 'single' }

  /** A device that changed its user settings before it ever had an account, and signs in to one now. */
  async function withItsOwnSettings(account: SignedInDevice) {
    deviceStore().change(saving(SETTINGS, mine, null, 500))
    return signedIn(account)
  }

  it('E9: the account’s user settings win if it has any: the device takes them, silently, and the account keeps its own', async () => {
    const account = await standInServer().signInToNewAccount()
    await push(account, [create('settings', 'user', theirs)])
    const { sync, held } = await withItsOwnSettings(account)

    expect(await sync()).toEqual(synced)

    expect(await held(SETTINGS)).toMatchObject({ state: 'synced', base: 1, doc: theirs })
    expect((await pull(account)).changed).toMatchObject([{ kind: 'settings', version: 1, doc: theirs }])
  })

  it('E9: an account that has no user settings gets the device’s', async () => {
    const account = await standInServer().signInToNewAccount()
    const { sync, held } = await withItsOwnSettings(account)

    expect(await sync()).toEqual(synced)

    expect(await held(SETTINGS)).toMatchObject({ state: 'synced', base: 1, doc: mine })
    expect((await pull(account)).changed).toMatchObject([{ kind: 'settings', version: 1, doc: mine }])
  })
})

describe('two devices of one account', () => {
  /** Two devices that both hold the exercise as the account has it, at version 1. */
  async function bothHoldingTheExercise() {
    const a = await device()
    const b = await secondDevice(a.account)
    a.save(A, own('at the start'))
    await a.sync()
    await b.sync()
    return { a, b, account: a.account }
  }
  const editOn = (device: { save: (key: RecordKey, doc: object, now: number) => void }, title: string, now: number) => device.save(A, own(title), now)

  it('Y6: an edit on each makes exactly one swap, on the device that sent second, and the account has the edit that was sent first', async () => {
    const { a, b, account } = await bothHoldingTheExercise()
    editOn(a, 'edited on the first', 2000)
    editOn(b, 'edited on the second', 3000)

    expect(await a.sync()).toEqual(synced)
    expect(await b.sync()).toEqual(synced)
    expect(await a.sync()).toEqual(synced)

    expect(await a.held(A)).toMatchObject({ state: 'synced', base: 2, doc: own('edited on the first') })
    expect(await b.held(A)).toMatchObject({ state: 'swapped', account: { version: 2, doc: own('edited on the first') }, swap: { doc: own('edited on the second') } })
    expect((await pull(account)).changed).toMatchObject([{ version: 2, doc: own('edited on the first') }])
  })

  it('Y6: a delete on one against an edit on the other is dropped, and the run says which record was kept: both devices show the edit', async () => {
    const { a, b, account } = await bothHoldingTheExercise()
    editOn(b, 'edited on the second', 2000)
    expect(await b.sync()).toEqual(synced)
    a.store.change(removing(A, 3000))

    expect(await a.sync()).toEqual({ ended: 'synced', kept: [A] })

    expect(await a.held(A)).toMatchObject({ state: 'synced', base: 2, doc: own('edited on the second') })
    expect(await b.sync()).toEqual(synced)
    expect(await b.held(A)).toMatchObject({ state: 'synced', base: 2, doc: own('edited on the second') })
    expect((await pull(account)).live).toEqual([['exercise', 'a']])
  })

  it('Y6: a delete on each ends with nothing: neither device holds the record, and the account has none', async () => {
    const { a, b, account } = await bothHoldingTheExercise()
    a.store.change(removing(A, 2000))
    b.store.change(removing(A, 3000))

    expect(await a.sync()).toEqual(synced)
    expect(await b.sync()).toEqual(synced)
    expect(await a.sync()).toEqual(synced)

    expect([await a.held(A), await b.held(A)]).toEqual([undefined, undefined])
    expect((await pull(account)).live).toEqual([])
  })
})
