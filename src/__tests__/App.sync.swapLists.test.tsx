import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoutineItem } from '../routines/model'
import type { RecordKey } from '../store/record'
import { open, sheetRows, tap } from '../test/app'
import { resetEngine } from '../test/metronomeEngine'
import { own, routine } from '../test/routines'
import { swapped, twoDevices } from '../test/swaps'
import { create } from '../test/sync.contract'

// What the lists, the catalogs, the exercise picker, the routine sheet and practising show of a swapped
// record (rules W1 to W3, W11 and W14), with a swap that two devices made on the stand-in server. alphaTab
// does not run in jsdom, so the notation is a line that says which exercise was asked for.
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

const MARK = 'Unsent version on this device'
const FILL: RecordKey = { kind: 'exercise', id: 'own-1' }
const FILLS: RecordKey = { kind: 'routine', id: 'r1' }
const item = (id: string, exerciseId: string, tempo = 60): RoutineItem => ({ id, exerciseId, tempo })
const mark = (on: HTMLElement) => within(on).queryByRole('img', { name: MARK })
const entry = (name: string | RegExp) => screen.findByRole('button', { name })
const tile = (name: RegExp) => screen.findByRole('link', { name })
const paper = () => screen.getByRole('article')

/** The account's fill and a routine of it and a built-in exercise, on both devices. */
const withFills = () =>
  twoDevices(
    create('exercise', 'own-1', own('own-1', 'My fill')),
    create('exercise', 'own-2', own('own-2', 'My groove')),
    create('routine', 'r1', routine('r1', 'Fills', item('i1', 'own-1'), item('i2', 'shuffle'))),
  )

/** The fill is swapped: edited on the other device, which the account has, and edited here, which is set aside. */
const fillSwapped = async () => swapped(await withFills(), FILL, own('own-1', 'Edited there', 90), own('own-1', 'Edited here', 100))
/** The fill is swapped with no account's version: deleted on the other device, and edited here. */
const fillSwappedAlone = async () => swapped(await withFills(), FILL, null, own('own-1', 'Edited here', 100))
/** The routine is swapped: renamed and shortened on the other device, renamed here. */
const routineSwapped = async () =>
  swapped(await withFills(), FILLS, routine('r1', 'Renamed there', item('i2', 'shuffle')), routine('r1', 'Renamed here', item('i1', 'own-1'), item('i2', 'shuffle'), item('i3', 'paradiddle')))
/** The routine is swapped with no account's version: deleted on the other device, and renamed here. */
const routineSwappedAlone = async () => swapped(await withFills(), FILLS, null, routine('r1', 'Renamed here', item('i1', 'own-1'), item('i2', 'shuffle')))

describe('a swapped exercise', () => {
  it('W1: is the account’s version in the Exercises list, never the swap', async () => {
    await fillSwapped()
    open('/exercises/own-1')

    expect(await screen.findByRole('heading', { name: 'Edited there' })).toBeTruthy()
    expect(paper().textContent).toContain('[notation: Edited there at 90]')
    expect(document.body.textContent).not.toContain('Edited here')
  })

  it('W1: is the account’s version in the exercise picker', async () => {
    await fillSwapped()
    open('/routines/r1/edit')
    await tap('Add exercises')

    const offered = within(await screen.findByRole('region', { name: 'Mine' }))
      .getAllByRole('button')
      .map((button) => button.textContent)
    expect(offered).toEqual(['[notation: Edited there at 90]Edited thereTap to add', '[notation: My groove at 80]My grooveTap to add'])
  })

  it('W1: is the account’s version on the routine sheet and on the routine’s tile', async () => {
    await fillSwapped()
    open('/routines')
    expect((await tile(/^Fills\s*2 exercises$/)).textContent).toContain('1. Edited there[notation: Edited there at 60]')

    await tap(/^Fills/, 'link')

    expect(sheetRows()).toEqual(['1. Edited there[notation: Edited there at 60]', '2. Shuffle[notation: Shuffle at 60]'])
  })

  it('W1: is the account’s version while practising', async () => {
    await fillSwapped()
    open('/routines/r1')
    await tap('Practise')

    expect(paper().textContent).toBe('1. Edited there[notation: Edited there at 60]')
  })

  it('W3: carries the mark on its entry in the Exercises list, and no other entry does', async () => {
    await fillSwapped()
    open('/exercises')

    expect(mark(await entry(`Edited there ${MARK}`))).toBeTruthy()
    expect(mark(await entry('My groove'))).toBeNull()
    expect(screen.getAllByRole('img', { name: MARK })).toHaveLength(1)
  })

  it('W11: selected in the list, to look at it, shows the account’s version and the mark and asks nothing', async () => {
    await fillSwapped()
    const { path } = open('/exercises')

    await tap(`Edited there ${MARK}`)

    expect(path()).toBe('/exercises/own-1')
    expect(await screen.findByRole('heading', { name: 'Edited there' })).toBeTruthy()
    expect(paper().textContent).toContain('[notation: Edited there at 90]')
    expect(mark(await entry(`Edited there ${MARK}`))).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('a swapped exercise with no account’s version', () => {
  it('W2: is in the Exercises list under the swap’s title, with the mark', async () => {
    await fillSwappedAlone()
    open('/exercises')

    expect(mark(await entry(`Edited here ${MARK}`))).toBeTruthy()
  })

  it('W2: is in no picker', async () => {
    await fillSwappedAlone()
    open('/routines/r1/edit')
    await tap('Add exercises')

    const offered = within(await screen.findByRole('region', { name: 'Mine' }))
      .getAllByRole('button')
      .map((button) => button.textContent)
    expect(offered).toEqual(['[notation: My groove at 80]My grooveTap to add'])
  })

  it('W2: is in no routine: its item is hidden on the tile, on the routine sheet and while practising (rule E2)', async () => {
    await fillSwappedAlone()
    open('/routines')
    expect((await tile(/^Fills\s*1 exercise$/)).textContent).toContain('1. Shuffle[notation: Shuffle at 60]')

    await tap(/^Fills/, 'link')
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 60]'])

    await tap('Practise')
    expect(paper().textContent).toBe('1. Shuffle[notation: Shuffle at 60]')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^Fills\s*1 of 1$/)
  })
})

describe('a swapped routine', () => {
  it('W1: is the account’s version on its tile in the Routines catalog, never the swap', async () => {
    await routineSwapped()
    open('/routines')

    const shown = await tile(/^Renamed there/)
    expect(shown.textContent).toContain('1 exercise')
    expect(shown.textContent).toContain('1. Shuffle[notation: Shuffle at 60]')
    expect(document.body.textContent).not.toContain('Renamed here')
  })

  it('W3: carries the mark on its tile in the Routines catalog, and no other tile does', async () => {
    const devices = await withFills()
    await swapped(devices, FILLS, routine('r1', 'Renamed there'), routine('r1', 'Renamed here'))
    devices.here.save({ kind: 'routine', id: 'r2' }, routine('r2', 'Grooves'))
    open('/routines')

    expect(mark(await tile(/^Renamed there/))).toBeTruthy()
    expect(mark(await tile(/^Grooves/))).toBeNull()
  })

  it('W14: is practised as the account’s version, at the address of its practice', async () => {
    await routineSwapped()
    const { path } = open('/routines/r1/practise')

    expect(paper().textContent).toBe('1. Shuffle[notation: Shuffle at 60]')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^Renamed there\s*1 of 1$/)
    expect(path()).toBe('/routines/r1/practise')
  })
})

describe('a swapped routine with no account’s version', () => {
  it('W2: is in the Routines catalog under the swap’s name, with the mark', async () => {
    await routineSwappedAlone()
    open('/routines')

    expect(mark(await tile(/^Renamed here/))).toBeTruthy()
  })

  it('W14: the address of its practice behaves like the address of a routine that does not exist', async () => {
    await routineSwappedAlone()
    const { path } = open('/routines/r1/practise')

    expect(await tile(/^Renamed here/)).toBeTruthy()
    expect(path()).toBe('/routines')
  })
})
