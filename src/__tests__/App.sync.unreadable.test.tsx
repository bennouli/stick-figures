import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newSheetExercise } from '../editor/sheet'
import type { DeviceRecord, RecordKey } from '../store/record'
import { aMoment, button, open, tap } from '../test/app'
import { breakableConnection } from '../test/connection'
import { routine, store, stored, storedOwn, storeOwn, whenStored } from '../test/routines'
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
afterEach(() => vi.restoreAllMocks())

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

/** How an open tab gets to know of what is stored in the place of its record: before a Save, or only by it. */
const KNOWN = [
  ['the tab has heard of it', shownAgain],
  ['the tab learns of it when the Save is stored', async () => {}],
] as const

describe('an editor that is open when its record becomes one that this version of the app cannot read', () => {
  const FRESH_ONLY = /^\/editor\/own-\w{12,14}$/
  /** A record in a state that this version of the app does not know. */
  const archived = { kind: 'exercise', id: 'own-1', arrival: 1, state: 'archived', theirs: sheet('Newer') }
  /** One that a newer version of the app has saved in another tab, with a drum that this one does not know. */
  const savedByANewerApp: DeviceRecord = { ...FILL, arrival: 0, state: 'unsent', doc: fromANewerApp('Newer'), savedAt: 2, base: null }
  /** The same when the fill had reached the account and that newer app had opened it before: what it saved is set aside. */
  const setAsideByANewerApp: DeviceRecord = { ...FILL, arrival: 0, state: 'swapped', account: { version: 3, doc: sheet('My fill'), savedAt: 1 }, swap: { doc: fromANewerApp('Newer'), savedAt: 2 } }
  const undo = () => button('Undo')
  const noWarning = () => expect(screen.queryByRole('alertdialog')).toBeNull()
  /** The user's own exercises that the app can read, each as its address in the editor and its title. */
  const readable = () => storedOwn().map(({ exercise }) => [`/editor/${exercise.id}`, exercise.title])

  /** The editor on the fill, with a beat that is not saved. Then `record` takes the fill's place. */
  async function openWhile(record: object, heard: () => Promise<unknown>) {
    storeOwn(sheet('My fill'))
    const page = open('/metronome', { strict: true })
    await page.goTo('/editor/own-1')
    await tap('Kick')
    await whenStored()
    await storeAsItIs(record)
    await heard()
    return page
  }

  it.each(KNOWN)('D10: its Save is stored as a new exercise under a fresh id, and the editor goes on with that one: %s', async (_, heard) => {
    const { path } = await openWhile(archived, heard)

    await tap('Save')
    await whenStored()
    await act(aMoment)

    noWarning()
    const saved = path()
    expect(saved).toMatch(FRESH_ONLY)
    expect(button('Saved ✓')).toBeTruthy()
    expect(readable()).toEqual([[saved, 'My fill']])
    expect(await fillInIndexedDB()).toEqual(archived)

    // It is the same editor: what was done before the Save can be undone, and the next Save is one of the new exercise.
    await userEvent.click(undo())
    await tap('Snare')
    await tap('Save')
    await whenStored()
    expect(path()).toBe(saved)
    expect(readable()).toEqual([[saved, 'My fill']])
    expect(JSON.stringify(storedOwn())).toContain('snare')
    expect(JSON.stringify(storedOwn())).not.toContain('kick')

    await tap('Close editor')
    expect(path()).toBe(saved.replace('editor', 'exercises'))
  })

  it('D10: the new address takes the place of the old one, so Back leads to where the editor was opened from', async () => {
    const { path, back } = await openWhile(archived, shownAgain)
    await tap('Save')
    expect(path()).toMatch(FRESH_ONLY)
    await back()
    expect(path()).toBe('/metronome')
  })

  it('D10: what is written while the Save is being stored stays as an unsaved change, and nothing is asked', async () => {
    const connection = await breakableConnection()
    const { path } = await openWhile(archived, async () => {})
    connection.hold()
    connection.drop()
    await tap('Save')
    await tap('Snare')

    connection.answer()
    await whenStored()
    await act(aMoment)

    noWarning()
    expect(path()).toMatch(FRESH_ONLY)
    expect(JSON.stringify(storedOwn())).not.toContain('snare')
    await tap('Save')
    await whenStored()
    expect(readable()).toEqual([[path(), 'My fill']])
    expect(JSON.stringify(storedOwn())).toContain('snare')
  })

  it('D10: two Saves before the first is stored make one new exercise, with what was saved last', async () => {
    const connection = await breakableConnection()
    const { path } = await openWhile(archived, async () => {})
    connection.hold()
    connection.drop()
    await tap('Save')
    await tap('Snare')
    await tap('Save')

    connection.answer()
    await whenStored()
    await act(aMoment)

    expect(readable()).toEqual([[path(), 'My fill']])
    expect(JSON.stringify(storedOwn())).toContain('snare')
  })

  describe.each([
    ['has saved the exercise in another tab', savedByANewerApp, []],
    ['has saved the exercise in another tab, which set that aside', setAsideByANewerApp, [['/editor/own-1', 'My fill']]],
  ])('D10: so it is when a newer version of the app %s, and that stays as it is', (_, record, others) => {
    it.each(KNOWN)('%s', async (_, heard) => {
      const { path } = await openWhile(record, heard)

      await tap('Save')
      await whenStored()
      await act(aMoment)

      expect(path()).toMatch(FRESH_ONLY)
      expect(readable()).toEqual([...others, [path(), 'My fill']])
      expect(await fillInIndexedDB()).toEqual(record)
    })
  })

  it('D10: the exercise it went on with can become unreadable in turn: the editor goes on with one more, and undo still reaches back', async () => {
    const { path } = await openWhile(archived, shownAgain)
    await tap('Save')
    await whenStored()
    await act(aMoment)
    const [, , second] = path().split('/')

    await storeAsItIs({ ...archived, id: second })
    await tap('Snare')
    await tap('Save')
    await whenStored()
    await act(aMoment)

    expect(path()).toMatch(FRESH_ONLY)
    expect(path()).not.toContain(second)
    expect(readable()).toEqual([[path(), 'My fill']])
    await userEvent.click(undo())
    await userEvent.click(undo())
    expect(undo().disabled).toBe(true)
    noWarning()
  })

  it('D10: Save does not warn of the routines that use the exercise: they keep the one that is stored', async () => {
    store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'own-1', tempo: 60 }))
    await openWhile(archived, shownAgain)
    await tap('Save')
    noWarning()
    expect(button('Saved ✓')).toBeTruthy()
  })

  it('Y17: a Save without unsaved changes stores nothing, and the address stays', async () => {
    const { path } = await openWhile(archived, shownAgain)
    await userEvent.click(undo())
    await tap('Save')
    await whenStored()
    await act(aMoment)
    expect(path()).toBe('/editor/own-1')
    expect((await inIndexedDB()).records).toEqual([archived])
  })
})

describe('an edit state that is open when its routine becomes one that this version of the app cannot read', () => {
  const archived = { kind: 'routine', id: 'r1', arrival: 1, state: 'archived', theirs: { id: 'r1', name: 'Newer', items: [] } }
  const warmUp = routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'shuffle', tempo: 60 })

  /** The routine with a version set aside that a newer version of the app saved in another tab. Its read view goes on showing the account's. */
  const setAsideByANewerApp: DeviceRecord = { kind: 'routine', id: 'r1', arrival: 0, state: 'swapped', account: { version: 3, doc: warmUp, savedAt: 1 }, swap: { doc: { newer: true }, savedAt: 2 } }

  /** The edit state of the routine. Then `record` takes the routine's place. */
  async function openWhile(record: object, heard: () => Promise<unknown>) {
    store(warmUp)
    const page = open('/routines/r1/edit', { strict: true })
    await whenStored()
    await storeAsItIs(record)
    await heard()
    return page
  }

  describe.each([
    ['its record is one of a newer version of the app', archived, []],
    ['a newer version of the app has saved it in another tab, which set that aside', setAsideByANewerApp, [warmUp]],
  ])('D10: its Save is stored as a new routine under a fresh id, and ends on that one’s read view: %s', (_, record, others) => {
    it.each(KNOWN)('%s', async (_, heard) => {
      const { path, goTo } = await openWhile(record, heard)
      await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ' 2')

      await tap('Save')
      await whenStored()
      await act(aMoment)

      expect(path()).toMatch(/^\/routines\/routine-\w{12,14}$/)
      expect(await screen.findByRole('heading', { name: 'Warm-up 2' })).toBeTruthy()
      const [, , fresh] = path().split('/')
      expect(stored()).toEqual([...others, { ...warmUp, id: fresh, name: 'Warm-up 2' }])
      expect((await inIndexedDB()).records).toContainEqual(record)

      // The routine's own address leads to it as before, if there is anything of it to be seen.
      await goTo('/routines/r1')
      expect(path()).toBe(others.length > 0 ? '/routines/r1' : '/routines')
    })
  })

  it.each(KNOWN)('Y17: a Save without unsaved changes stores nothing, and leads to the catalog: %s', async (_, heard) => {
    const { path } = await openWhile(archived, heard)
    await tap('Save')
    await whenStored()
    await act(aMoment)
    expect(path()).toBe('/routines')
    expect((await inIndexedDB()).records).toEqual([archived])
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
