import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newSheetExercise } from '../editor/sheet'
import type { DeviceRecord, RecordKey } from '../store/record'
import { open, tap } from '../test/app'
import { storedOwn, whenStored } from '../test/routines'
import { standInServer } from '../test/standInServer'
import { heldNow, noQuestion } from '../test/swaps'
import { signedIn } from '../test/sync'
import { create, edit, pull, push } from '../test/sync.contract'
import { inIndexedDB, startAgain, storeAsItIs } from '../test/tabs'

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
