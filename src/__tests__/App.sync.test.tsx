import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoutineItem } from '../routines/model'
import { deviceStore } from '../store/deviceStore'
import { heldAt, removing } from '../store/held'
import type { RecordKey } from '../store/record'
import { open, tap } from '../test/app'
import { engine, resetEngine } from '../test/metronomeEngine'
import { own, routine, stored } from '../test/routines'
import { newAccount, signedIn } from '../test/sync'
import { create, edit, pull, push } from '../test/sync.contract'

// What the app shows when a sync run changes what the device holds, with a real run against the stand-in
// server. alphaTab does not run in jsdom, so the notation is a line that says which exercise was asked
// for, and the metronome's engine makes no sound.
vi.mock('../components/LazyScore', async () => ({ LazyScore: (await import('../test/notation')).NotationLine }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))
vi.mock('../audio/metronome', async (original) => ({
  ...(await original<typeof import('../audio/metronome')>()),
  Metronome: (await import('../test/metronomeEngine')).SilentEngine,
}))

beforeEach(() => {
  localStorage.clear()
  resetEngine()
})
afterEach(() => vi.restoreAllMocks())

const FILL: RecordKey = { kind: 'exercise', id: 'own-1' }
const item = (id: string, exerciseId: string, tempo = 60): RoutineItem => ({ id, exerciseId, tempo })
const tile = (name: RegExp) => screen.getByRole('link', { name })
const paper = () => screen.getByRole('article')
const place = () => screen.getByRole('heading', { level: 1 }).textContent
const sheetRows = () => within(screen.getByRole('article')).getAllByRole('listitem').map((row) => row.textContent)

/**
 * The app's device, signed in to an account that holds these records, which it has received. `run` is a
 * sync run of the device, and resolves once the app has drawn what the run stored.
 */
async function signedInWith(...records: ReturnType<typeof create>[]) {
  const account = await newAccount()
  await push(account, records)
  const device = await signedIn(account)
  const run = () => act(() => device.sync())
  await run()
  /** The version the account has of a record, as this device knows it. */
  const versionOf = (key: RecordKey) => {
    const record = heldAt(deviceStore().records(), key)
    return record?.state === 'synced' && record.base !== null ? record.base : 0
  }
  return { account, run, versionOf }
}

describe('an exercise that a sync run brings back', () => {
  it('E5: is shown again in every routine that was not saved since', async () => {
    const { account, run, versionOf } = await signedInWith(
      create('exercise', 'own-1', own('own-1', 'My fill')),
      create('routine', 'r1', routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle'))),
      create('routine', 'r2', routine('r2', 'Fills', item('i3', 'own-1'), item('i4', 'shuffle'))),
    )
    open('/routines')
    // The user deletes the exercise on this device. Its delete waits to be sent, and its items are hidden.
    const itsVersion = versionOf(FILL)
    await act(async () => deviceStore().change(removing(FILL, 2000)))
    expect(tile(/^Warm-up\s*1 exercise$/)).toBeTruthy()
    // The second routine is saved from its edit state, with a change, while the exercise is away.
    await tap(/^Fills/, 'link')
    await tap('Edit')
    await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ', renamed')
    await tap('Save')
    await tap('Back to Routines', 'link')
    // It was edited on another device meanwhile, so the account keeps it and the delete is dropped.
    await push(account, [edit('exercise', 'own-1', itsVersion, own('own-1', 'My fill, with flams'))])

    expect(await run()).toEqual({ ended: 'synced', kept: [FILL] })

    expect(tile(/^Warm-up\s*2 exercises$/).textContent).toContain('1. My fill, with flams[notation: My fill, with flams at 60]2. Shuffle[notation: Shuffle at 60]')
    expect(tile(/^Fills, renamed\s*1 exercise$/).textContent).toContain('1. Shuffle[notation: Shuffle at 60]')
    expect(stored().map(({ id, items }) => [id, items.map(({ id }) => id)])).toEqual([
      ['r1', ['i1', 'i2']],
      ['r2', ['i4']],
    ])
  })

  it('Y17: is back in a routine whose edit state was saved without a change meanwhile: that Save stored nothing, made no version, and dropped no item', async () => {
    const WARM_UP: RecordKey = { kind: 'routine', id: 'r1' }
    const { account, run, versionOf } = await signedInWith(
      create('exercise', 'own-1', own('own-1', 'My fill')),
      create('routine', 'r1', routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle'))),
    )
    const [itsVersion, theRoutinesVersion] = [versionOf(FILL), versionOf(WARM_UP)]
    // The user deletes the exercise on this device, so the routine has an item whose exercise is not there.
    await act(async () => deviceStore().change(removing(FILL, 2000)))
    const { path } = open('/routines/r1/edit')
    await screen.findByRole('textbox', { name: 'Routine name' })
    const before = heldAt(deviceStore().records(), WARM_UP)

    await tap('Save')

    // Nothing is stored: the routine is no unsent change, and it still holds the item.
    expect(path()).toBe('/routines/r1')
    expect(heldAt(deviceStore().records(), WARM_UP)).toBe(before)
    expect(before).toMatchObject({ state: 'synced', doc: { items: [{ id: 'i1' }, { id: 'i2' }] } })
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 60]'])
    // The exercise was edited on another device meanwhile, so the delete is dropped and the exercise comes back.
    await push(account, [edit('exercise', 'own-1', itsVersion, own('own-1', 'My fill, with flams'))])
    expect(await run()).toEqual({ ended: 'synced', kept: [FILL] })

    expect(sheetRows()).toEqual(['1. My fill, with flams[notation: My fill, with flams at 60]', '2. Shuffle[notation: Shuffle at 60]'])
    // No version of the routine was made: the account has the one it had.
    const routines = (await pull(account)).changed.filter(({ kind }) => kind === 'routine')
    expect(routines).toMatchObject([{ id: 'r1', version: theRoutinesVersion, doc: { items: [{ id: 'i1' }, { id: 'i2' }] } }])
  })
})

describe('a change that a sync run receives while a routine is practised', () => {
  /** A routine of the user's own fill and a built-in exercise, which the account holds, practised from its read view. */
  async function practisingFills() {
    const device = await signedInWith(
      create('exercise', 'own-1', own('own-1', 'My fill', 92)),
      create('routine', 'r1', routine('r1', 'Fills', item('i1', 'own-1', 92), item('i2', 'shuffle', 70))),
    )
    const page = open('/routines/r1')
    await tap('Practise')
    await tap('Click')
    return { ...device, ...page }
  }

  it('E12: an edit of an exercise in it does not change what is practised, and shows when practice is left', async () => {
    const { account, run, versionOf, path } = await practisingFills()
    await push(account, [edit('exercise', 'own-1', versionOf(FILL), own('own-1', 'My fill, with flams', 100))])

    await run()

    expect(place()).toMatch(/^Fills\s*1 of 2$/)
    expect(paper().textContent).toBe('1. My fill[notation: My fill at 92]')
    expect(engine.running).toBe(true)
    await tap('Next')
    await tap('Previous exercise')
    expect(paper().textContent).toBe('1. My fill[notation: My fill at 92]')
    await tap('Stop practising')
    expect(path()).toBe('/routines/r1')
    expect(sheetRows()[0]).toBe('1. My fill, with flams[notation: My fill, with flams at 92]')
  })

  it('E12: a delete of an exercise in it and a rename of the routine neither move nor end the practice: they show when practice is left', async () => {
    const { account, run, versionOf, path } = await practisingFills()
    await tap('Next')
    const routineKey: RecordKey = { kind: 'routine', id: 'r1' }
    await push(account, [
      { ...edit('exercise', 'own-1', versionOf(FILL), own('own-1', 'x')), doc: null },
      edit('routine', 'r1', versionOf(routineKey), routine('r1', 'Evening', item('i1', 'own-1', 92), item('i2', 'shuffle', 70))),
    ])

    await run()

    expect(path()).toBe('/routines/r1/practise')
    expect(place()).toMatch(/^Fills\s*2 of 2$/)
    expect(engine.running).toBe(true)
    await tap('Previous exercise')
    expect(paper().textContent).toBe('1. My fill[notation: My fill at 92]')
    await tap('Stop practising')
    expect(screen.getByRole('heading', { name: 'Evening' })).toBeTruthy()
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 70]'])
  })
})

describe('a change that a sync run receives while a routine’s edit state is open', () => {
  it('Y12: changes nothing of what edit state shows, and its save is set aside as a swap beside what arrived', async () => {
    const { account, run, versionOf } = await signedInWith(create('routine', 'r1', routine('r1', 'As opened', item('i1', 'shuffle'))))
    const key: RecordKey = { kind: 'routine', id: 'r1' }
    open('/routines/r1/edit')
    const name = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Routine name' })
    await push(account, [edit('routine', 'r1', versionOf(key), routine('r1', 'Renamed elsewhere'))])

    await run()

    expect(name.value).toBe('As opened')
    expect(within(screen.getByRole('list', { name: 'Exercises in this routine' })).getAllByRole('listitem')).toHaveLength(1)
    // What arrived is what the device holds. A Save of a change now meets a record that edit state did not open.
    await userEvent.type(name, ', and mine')
    await tap('Save')
    expect(heldAt(deviceStore().records(), key)).toMatchObject({ state: 'swapped', account: { doc: { name: 'Renamed elsewhere', items: [] } }, swap: { doc: { name: 'As opened, and mine' } } })
  })
})
