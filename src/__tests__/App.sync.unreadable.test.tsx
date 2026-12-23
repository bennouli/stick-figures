import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newSheetExercise } from '../editor/sheet'
import type { DeviceRecord, RecordKey } from '../store/record'
import { open, tap } from '../test/app'
import { routine, stored, storedOwn, whenStored } from '../test/routines'
import { standInServer } from '../test/standInServer'
import { asksAbout, heldNow, noQuestion, question } from '../test/swaps'
import { signedIn } from '../test/sync'
import { create, edit, pull, push } from '../test/sync.contract'
import { inIndexedDB, shownAgain, startAgain, storeAsItIs } from '../test/tabs'

// What a newer version of the app has made of an exercise and this one cannot read (rules D10 and E11),
// with the real editor. The account gets it as from a device that runs the newer version. alphaTab does not
// run in jsdom, so there is no notation.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetSurface', () => ({ SheetSurface: () => null }))

beforeEach(() => localStorage.clear())

const FILL: RecordKey = { kind: 'exercise', id: 'own-1' }
/** The address of a new exercise under an id that was just made. */
const FRESH = /^\/editor\/own-\w{12,14}/
/** An exercise as the sheet editor stores it, with a bar to write into. */
const sheet = (title: string) => ({ exercise: { ...newSheetExercise('own-1'), title } })
/** The same with a drum that this version of the app does not know. */
const fromANewerApp = (title: string) => {
  const { exercise } = sheet(title)
  return { exercise: { ...exercise, measures: [{ voices: [[{ duration: 4, notes: [{ instrument: 'cowbell' }] }]] }] } }
}
const held = () => heldNow(FILL)
/** What IndexedDB holds of the fill. */
const fillInIndexedDB = async () => (await inIndexedDB()).records.find((record) => (record as DeviceRecord).id === 'own-1')

/** The app's device with the account's fill on it, and the account as another device of it would push to and pull from. */
async function withFill() {
  const account = await standInServer().signInToNewAccount()
  await push(account, [create('exercise', 'own-1', sheet('My fill'))])
  const here = await signedIn(account)
  const run = () => act(() => here.sync())
  await run()
  /** A device with a newer version of the app changes the fill: the account has it at once. */
  const changedByANewerApp = () => push(account, [edit('exercise', 'own-1', 1, fromANewerApp('Newer'))])
  /** The fill as the account holds it. */
  const inTheAccount = async () => (await pull(account)).changed.find(({ id }) => id === 'own-1')?.doc
  return { account, here, run, changedByANewerApp, inTheAccount }
}

describe('the address of a swapped exercise of which this version of the app cannot read one of the two versions', () => {
  it('E11: when that is the account’s, opens a new exercise under a fresh id, and saving it leaves both versions as they are', async () => {
    const { here, run, changedByANewerApp, inTheAccount } = await withFill()
    await changedByANewerApp()
    here.save(FILL, sheet('Mine'))
    await run()
    const swapped = held()
    expect(swapped).toMatchObject({ state: 'swapped', account: { doc: fromANewerApp('Newer') }, swap: { doc: sheet('Mine') } })

    const { path } = open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    await whenStored()
    await run()

    noQuestion()
    expect(path()).toMatch(FRESH)
    expect(storedOwn().map(({ exercise }) => `/editor/${exercise.id}`)).toEqual([path()])
    expect(await fillInIndexedDB()).toEqual(swapped)
    expect(await inTheAccount()).toEqual(fromANewerApp('Newer'))
  })

  it('E11: when that is this device’s, Edit opens a copy of the account’s version under a fresh id, and saving it leaves both versions as they are', async () => {
    const swapped: DeviceRecord = { ...FILL, arrival: 4, state: 'swapped', account: { version: 3, doc: sheet('Theirs'), savedAt: 1 }, swap: { doc: fromANewerApp('Mine'), savedAt: 2 } }
    await storeAsItIs(swapped)
    await startAgain()

    const { address, path } = open('/exercises/own-1')
    await tap('Edit')
    await tap('Kick')
    await tap('Save')
    await whenStored()

    noQuestion()
    expect(address()).toMatch(FRESH)
    expect(address()).toContain('?copyOf=own-1')
    expect(storedOwn().map(({ exercise }) => [`/editor/${exercise.id}`, exercise.title])).toEqual([
      ['/editor/own-1', 'Theirs'],
      [path(), 'Theirs (copy)'],
    ])
    expect(await fillInIndexedDB()).toEqual(swapped)
  })
})

describe('a swapped routine of which this version of the app cannot read the version that is set aside', () => {
  const FRESH_ROUTINE = /^\/routines\/routine-\w{12,14}\/edit$/
  const theirs = routine('r1', 'Theirs', { id: 'i1', exerciseId: 'shuffle', tempo: 60 })
  /** The same routine as a newer version of the app stores it, with an item this one does not know. */
  const swapped: DeviceRecord = {
    kind: 'routine',
    id: 'r1',
    arrival: 4,
    state: 'swapped',
    account: { version: 3, doc: theirs, savedAt: 1 },
    swap: { doc: { id: 'r1', name: 'Mine', items: [{ pause: 30 }] }, savedAt: 2 },
  }
  const inIt = () => heldNow({ kind: 'routine', id: 'r1' })
  const name = () => screen.findByRole<HTMLInputElement>('textbox', { name: 'Routine name' })

  beforeEach(async () => {
    await storeAsItIs(swapped)
    await startAgain()
  })

  it.each([
    ['Edit on its read view', '/routines/r1', () => tap('Edit')],
    ['the address of its edit state', '/routines/r1/edit', async () => {}],
  ])('W13: %s opens a copy of the account’s version under a fresh id without a question, and saving it leaves both versions as they are', async (_, from, enter) => {
    const { path, goTo } = open(from, { strict: true })
    await enter()

    expect((await name()).value).toBe('Theirs (copy)')
    noQuestion()
    expect(path()).toMatch(FRESH_ROUTINE)
    const [, , fresh] = path().split('/')
    await userEvent.type(await name(), ' 2')
    await tap('Save')

    expect(path()).toBe(`/routines/${fresh}`)
    expect(await screen.findByRole('heading', { name: 'Theirs (copy) 2' })).toBeTruthy()
    await whenStored()
    expect(stored()).toEqual([theirs, { ...theirs, id: fresh, name: 'Theirs (copy) 2' }])
    expect(inIt()).toEqual(swapped)

    await goTo('/routines/r1')
    expect(await screen.findByRole('heading', { name: 'Theirs' })).toBeTruthy()
  })

  it('W13: cancelling the copy stores nothing and goes back to the read view it was made from', async () => {
    const { path } = open('/routines/r1')
    await tap('Edit')
    await name()

    await tap('Cancel')

    expect(path()).toBe('/routines/r1')
    expect(await screen.findByRole('heading', { name: 'Theirs' })).toBeTruthy()
    expect((await inIndexedDB()).records).toEqual([swapped])
  })

  it('E11: Back from the copy does not lead to the address it took the place of, and the copy that was never saved is gone after a reload', async () => {
    const { path, back, forward, reload } = open('/routines/r1')
    await tap('Edit')
    await name()
    const copy = path()

    await back()
    expect(path()).toBe('/routines/r1')
    await forward()
    expect(path()).toBe(copy)
    expect((await name()).value).toBe('Theirs (copy)')

    await reload()
    expect(path()).toBe('/routines')
  })
})

describe('an editor that is open when a version arrives that this version of the app cannot read', () => {
  it('Y12: its first Save sets its content aside without a question, and no later Save ends that swap: it holds what was saved last, and the account keeps its version', async () => {
    const { run, changedByANewerApp, inTheAccount } = await withFill()
    open('/editor/own-1')
    await tap('Kick')
    await changedByANewerApp()
    await run()

    await tap('Save')
    await run()
    const first = held()
    expect(first).toMatchObject({ state: 'swapped', account: { version: 2, doc: fromANewerApp('Newer') } })
    noQuestion()

    await tap('Snare')
    await tap('Save')
    await run()

    const second = held()
    expect(second).toMatchObject({ state: 'swapped', account: { version: 2, doc: fromANewerApp('Newer') }, swap: { doc: { exercise: { title: 'My fill' } } } })
    // What was saved last, not what the first Save set aside.
    expect(second).not.toEqual(first)
    expect(JSON.stringify(second)).toContain('snare')
    expect(await inTheAccount()).toEqual(fromANewerApp('Newer'))
  })

  it('W12: once a version arrives that it can read, the question is asked, and the Save after the answer is an ordinary one', async () => {
    const { account, run, changedByANewerApp } = await withFill()
    open('/editor/own-1')
    await tap('Kick')
    await changedByANewerApp()
    await run()
    await tap('Save')

    await push(account, [edit('exercise', 'own-1', 2, sheet('Edited there'))])
    await run()

    expect(await question(asksAbout('Edited there'))).toBeTruthy()
    await tap('Open this device’s')
    await tap('Save')
    expect(held()).toMatchObject({ state: 'unsent', base: 3, doc: { exercise: { title: 'My fill' } } })
  })
})

describe('the address of an exercise whose stored record this version of the app cannot read as a record', () => {
  /** A record in a state that this version of the app does not know. */
  const archived = { kind: 'exercise', id: 'own-1', arrival: 1, state: 'archived', theirs: sheet('Newer') }

  it.each([
    ['the app starts with it', startAgain],
    ['a newer version of the app stores it in another tab', shownAgain],
  ])('E11: opens a new exercise under a fresh id, whose Save is stored, and the record stays as it is: %s', async (_, readBy) => {
    await storeAsItIs(archived)
    await readBy()

    const { path, reload } = open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    expect(await screen.findByRole('button', { name: 'Saved ✓' })).toBeTruthy()
    expect(path()).toMatch(FRESH)
    await reload()

    expect(storedOwn().map(({ exercise }) => `/editor/${exercise.id}`)).toEqual([path()])
    expect(await fillInIndexedDB()).toEqual(archived)
  })

  it('D10: a routine has no such way: the address of one that cannot be read leads to the catalog, and nothing can be saved under its id', async () => {
    const routine = { kind: 'routine', id: 'r1', arrival: 1, state: 'archived', theirs: { id: 'r1', name: 'Newer', items: [] } }
    await storeAsItIs(routine)
    await startAgain()

    const { path, goTo } = open('/routines/r1/edit')
    expect(path()).toBe('/routines')
    await goTo('/routines/r1')
    expect(path()).toBe('/routines')
    expect((await inIndexedDB()).records).toEqual([routine])
  })
})
