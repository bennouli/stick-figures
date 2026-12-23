import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoutineItem } from '../routines/model'
import { discarding } from '../store/held'
import type { DeviceRecord, RecordKey } from '../store/record'
import { open, sheetRows, tap } from '../test/app'
import { resetEngine } from '../test/metronomeEngine'
import { routine } from '../test/routines'
import { accountsVersion, asksAbout, asksAboutDeleted, changedElsewhere, choices, heldNow, MARK, noQuestion, question, SAVED, swapped, twoDevices, versions, written } from '../test/swaps'
import { create } from '../test/sync.contract'
import { heardFrom, otherTab } from '../test/tabs'

// The swap question for a routine (rules W13 to W15), and a routine that becomes swapped while something is
// open on it (rule W12), with a swap that two devices made on the stand-in server. alphaTab does not run in jsdom, so the notation is a line that says which exercise was asked for.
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

const FILLS: RecordKey = { kind: 'routine', id: 'r1' }
const item = (id: string, exerciseId: string, tempo = 60): RoutineItem => ({ id, exerciseId, tempo })
const held = () => heldNow(FILLS)

const ASKED = asksAbout('Renamed there')
const ASKED_DELETED = asksAboutDeleted('Renamed here')
const tile = (name: RegExp) => screen.findByRole('link', { name })
const nameInEditState = async () => (await screen.findByRole<HTMLInputElement>('textbox', { name: 'Routine name' })).value
const itemsInEditState = () => within(screen.getByRole('list', { name: 'Exercises in this routine' })).queryAllByRole('listitem')

const THEIRS = routine('r1', 'Renamed there', item('i1', 'shuffle'))
const MINE = routine('r1', 'Renamed here', item('i1', 'shuffle'), item('i2', 'paradiddle'))
const withFills = () => twoDevices(create('routine', 'r1', routine('r1', 'Fills', item('i1', 'shuffle'))))

/** The routine is swapped: renamed on the other device, which the account has; renamed and extended here, which is set aside. */
async function routineSwapped() {
  const devices = await withFills()
  return { ...devices, made: await swapped(devices, FILLS, THEIRS, MINE) }
}
/** The routine is swapped with no account's version: deleted on the other device, renamed and extended here. */
async function routineSwappedAlone() {
  const devices = await withFills()
  return { ...devices, made: await swapped(devices, FILLS, null, MINE) }
}

describe('opening a swapped routine’s read view', () => {
  it('W13: asks the same question, with the two times, before the read view shows anything', async () => {
    await routineSwapped()
    const { path } = open('/routines')

    await tap(/^Renamed there/, 'link')

    const dialog = await question(ASKED)
    expect(path()).toBe('/routines/r1')
    expect(choices(dialog)).toEqual(['Open the account’s', 'Open this device’s', 'Discard this device’s'])
    expect(versions(dialog)).toEqual([
      ['In your account', written(SAVED.inAccount)],
      ['On this device', `${written(SAVED.onDevice)} not sent`],
    ])
    expect(screen.queryByRole('button', { name: 'Practise' })).toBeNull()
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('W13: “Open the account’s” shows the read view, and the swap remains', async () => {
    const { made } = await routineSwapped()
    open('/routines/r1')

    await tap('Open the account’s')

    expect(await screen.findByRole('button', { name: 'Practise' })).toBeTruthy()
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 60]'])
    expect(screen.getByRole('heading', { name: 'Renamed there' })).toBeTruthy()
    noQuestion()
    expect(held()).toBe(made)
  })

  it('W13: Edit, after “Open the account’s”, opens the edit state with the account’s version and does not ask again', async () => {
    const { made } = await routineSwapped()
    const { path } = open('/routines/r1')
    await tap('Open the account’s')

    await tap('Edit')

    expect(await nameInEditState()).toBe('Renamed there')
    expect(path()).toBe('/routines/r1/edit')
    noQuestion()
    // W7: a save of a change from there ends the swap, as an unsent change made from the account's version.
    await userEvent.type(screen.getByRole('textbox', { name: 'Routine name' }), ', and mine')
    await tap('Save')
    expect(held()).toMatchObject({ state: 'unsent', base: accountsVersion(made), doc: { name: 'Renamed there, and mine' } })
    expect(await screen.findByRole('button', { name: 'Practise' })).toBeTruthy()
    noQuestion()
  })

  it('W13: “Open this device’s” opens the edit state with the swap as unsaved changes on top of the account’s version, and Save ends the swap', async () => {
    const { made } = await routineSwapped()
    const { path } = open('/routines/r1')

    await tap('Open this device’s')

    expect(await nameInEditState()).toBe('Renamed here')
    expect(path()).toBe('/routines/r1/edit')
    expect(itemsInEditState()).toHaveLength(2)
    expect(held()).toBe(made)
    noQuestion()
    await tap('Save')
    expect(held()).toMatchObject({ state: 'unsent', base: accountsVersion(made), doc: MINE })
    expect(path()).toBe('/routines/r1')
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 60]', '2. Single paradiddle[notation: Single paradiddle at 60]'])
    noQuestion()
  })

  it('W13: Cancel asks about the unsaved changes that the swap is, and keeps the swap', async () => {
    const { made } = await routineSwapped()
    const { path } = open('/routines/r1')
    await tap('Open this device’s')
    await nameInEditState()

    await tap('Cancel')
    expect(await screen.findByRole('alertdialog', { name: 'Discard your changes?' })).toBeTruthy()
    await tap('Discard')

    expect(path()).toBe('/routines/r1')
    expect(held()).toBe(made)
    // That opens the read view again, and the swap is still there.
    expect(await question(ASKED)).toBeTruthy()
  })

  it('W13: leaving the edit state for another tab keeps the swap', async () => {
    const { made } = await routineSwapped()
    const { path } = open('/routines/r1')
    await tap('Open this device’s')
    await nameInEditState()

    await tap('Metronome', 'link')
    await tap('Discard')

    expect(path()).toBe('/metronome')
    expect(held()).toBe(made)
  })

  it('W13: “Discard this device’s” ends the swap and shows the read view', async () => {
    const { made } = await routineSwapped()
    open('/routines/r1')

    await tap('Discard this device’s')

    expect(await screen.findByRole('button', { name: 'Practise' })).toBeTruthy()
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 60]'])
    expect(held()).toMatchObject({ state: 'synced', base: accountsVersion(made), doc: THEIRS })
    noQuestion()
    await tap('Back to Routines', 'link')
    expect(within(await tile(/^Renamed there/)).queryByRole('img', { name: MARK })).toBeNull()
  })

  it('W13: closing the question without choosing returns to the catalog and changes nothing (rule W10)', async () => {
    const { made } = await routineSwapped()
    const { path, back } = open('/metronome')
    await tap('Routines', 'link')
    await tap(/^Renamed there/, 'link')
    await question(ASKED)

    await userEvent.keyboard('{Escape}')

    expect(await tile(/^Renamed there/)).toBeTruthy()
    expect(path()).toBe('/routines')
    noQuestion()
    expect(held()).toBe(made)
    // Back does not lead into the question again.
    await back()
    expect(path()).toBe('/routines')
    noQuestion()
  })

  it('W13: the read view asks again when the routine is opened again while its swap is still there', async () => {
    await routineSwapped()
    open('/routines/r1')
    await tap('Open the account’s')
    await tap('Back to Routines', 'link')

    await tap(/^Renamed there/, 'link')

    expect(await question(ASKED)).toBeTruthy()
  })

  it('W13: each routine is opened on its own: back from another routine’s read view, past the catalog, the question is asked', async () => {
    const devices = await routineSwapped()
    devices.here.save({ kind: 'routine', id: 'r2' }, routine('r2', 'Grooves', item('i1', 'shuffle')))
    const { path, backBy } = open('/routines/r1')
    await tap('Open the account’s')
    await tap('Back to Routines', 'link')
    await tap(/^Grooves/, 'link')
    expect(await screen.findByRole('heading', { name: 'Grooves' })).toBeTruthy()

    await backBy(2)

    expect(path()).toBe('/routines/r1')
    expect(await question(ASKED)).toBeTruthy()
  })
})

describe('a swapped routine with no account’s version', () => {
  it('W13: its read view asks the question of rule W9, with two choices', async () => {
    await routineSwappedAlone()
    open('/routines')

    await tap(/^Renamed here/, 'link')

    expect(choices(await question(ASKED_DELETED))).toEqual(['Open this device’s', 'Discard this device’s'])
  })

  it('W13: “Open this device’s” opens the edit state with the swap, and saving brings the routine back', async () => {
    await routineSwappedAlone()
    const { path } = open('/routines/r1')

    await tap('Open this device’s')
    expect(await nameInEditState()).toBe('Renamed here')
    expect(itemsInEditState()).toHaveLength(2)
    await tap('Save')

    // W7: a new record, because the account's version was a deleted one.
    expect(held()).toMatchObject({ state: 'unsent', base: null, doc: MINE })
    expect(path()).toBe('/routines/r1')
    expect(await screen.findByRole('button', { name: 'Practise' })).toBeTruthy()
    noQuestion()
  })

  it('W13: Cancel from its edit state returns to the catalog and keeps the swap', async () => {
    const { made } = await routineSwappedAlone()
    const { path } = open('/routines/r1')
    await tap('Open this device’s')
    await nameInEditState()

    await tap('Cancel')
    // As for an exercise: what the question opened is unsaved changes, also when there is no version below.
    const asking = await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    expect(asking.textContent).toContain('The routine goes back to how it was before you tapped Edit.')
    await tap('Discard')

    expect(within(await tile(/^Renamed here/)).getByRole('img', { name: MARK })).toBeTruthy()
    expect(path()).toBe('/routines')
    expect(held()).toBe(made)
  })

  it('W13: “Discard this device’s” removes the record and returns to the catalog', async () => {
    await routineSwappedAlone()
    const { path } = open('/routines/r1')

    await tap('Discard this device’s')

    expect(await screen.findByRole('button', { name: 'New routine' })).toBeTruthy()
    expect(path()).toBe('/routines')
    expect(held()).toBeUndefined()
    expect(screen.queryByRole('link', { name: /Renamed/ })).toBeNull()
  })
})

describe('the address of a swapped routine’s edit state', () => {
  it('W13: asks the question too, before the edit state shows anything', async () => {
    await routineSwapped()
    open('/routines/r1/edit')

    expect(choices(await question(ASKED))).toEqual(['Open the account’s', 'Open this device’s', 'Discard this device’s'])
    expect(screen.queryByRole('textbox', { name: 'Routine name' })).toBeNull()
  })

  it('W13: “Open the account’s” there opens the edit state with the account’s version: its Save without a change stores nothing (rule Y17)', async () => {
    const { made } = await routineSwapped()
    const { path } = open('/routines/r1/edit')

    await tap('Open the account’s')
    expect(await nameInEditState()).toBe('Renamed there')
    expect(itemsInEditState()).toHaveLength(1)
    await tap('Save')

    expect(path()).toBe('/routines/r1')
    expect(held()).toBe(made)
  })

  it.each([
    ['the account says that it deleted the routine', 0, expect.objectContaining({ doc: null })],
    ['the account has no trace of the routine left', 31, null],
  ])('Y17: its Save without a change keeps the swap also when the routine was deleted on another device meanwhile: %s', async (_, daysLater, account) => {
    const devices = await routineSwapped()
    const { path } = open('/routines/r1')
    await tap('Open the account’s')
    await tap('Edit')
    expect(await nameInEditState()).toBe('Renamed there')
    await changedElsewhere(devices, FILLS, null)
    await devices.server.letDaysPass(daysLater)
    await devices.run()
    const alone = held()
    expect(alone).toMatchObject({ state: 'swapped', account, swap: { doc: MINE } })

    await tap('Save')

    expect(held()).toBe(alone)
    // There is nothing to read any more. What was set aside is still there to be opened.
    expect(path()).toBe('/routines')
    expect(within(await tile(/^Renamed here/)).getByRole('img', { name: MARK })).toBeTruthy()
  })

  it('W13: “Open this device’s” there opens the edit state with the swap as unsaved changes: Save ends the swap', async () => {
    const { made } = await routineSwapped()
    open('/routines/r1/edit')

    await tap('Open this device’s')
    expect(await nameInEditState()).toBe('Renamed here')
    await tap('Save')

    expect(held()).toMatchObject({ state: 'unsent', base: accountsVersion(made), doc: MINE })
  })

  it('W13: “Discard this device’s” there ends the swap and opens the edit state with the account’s version', async () => {
    const { made } = await routineSwapped()
    const { path } = open('/routines/r1/edit')

    await tap('Discard this device’s')

    expect(await nameInEditState()).toBe('Renamed there')
    expect(path()).toBe('/routines/r1/edit')
    expect(held()).toMatchObject({ state: 'synced', base: accountsVersion(made), doc: THEIRS })
    noQuestion()
  })

  it('W13: closing the question there returns to the catalog and changes nothing', async () => {
    const { made } = await routineSwapped()
    const { path } = open('/routines/r1/edit')
    await question(ASKED)

    await userEvent.keyboard('{Escape}')

    expect(await tile(/^Renamed there/)).toBeTruthy()
    expect(path()).toBe('/routines')
    expect(held()).toBe(made)
  })

  it('W13: with no account’s version “Discard this device’s” there removes the record and returns to the catalog', async () => {
    await routineSwappedAlone()
    const { path } = open('/routines/r1/edit')
    await question(ASKED_DELETED)

    await tap('Discard this device’s')

    expect(await screen.findByRole('button', { name: 'New routine' })).toBeTruthy()
    expect(path()).toBe('/routines')
    expect(held()).toBeUndefined()
  })
})

describe('practising a swapped routine', () => {
  it('W14: never asks: neither at the address of its practice nor when it is started from the read view', async () => {
    await routineSwapped()
    const { path } = open('/routines/r1/practise')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^Renamed there\s*1 of 1$/)
    noQuestion()

    await tap('Stop practising')
    await tap('Open the account’s')
    await tap('Practise')

    expect(path()).toBe('/routines/r1/practise')
    expect(screen.getByRole('article').textContent).toBe('1. Shuffle[notation: Shuffle at 60]')
    noQuestion()
    // Back in the read view the routine is still open, and the answer still holds.
    await tap('Stop practising')
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeTruthy()
    noQuestion()
  })

  it('W14: a routine that becomes swapped while it is practised asks nothing', async () => {
    const devices = await withFills()
    open('/routines/r1/practise')

    await swapped(devices, FILLS, THEIRS, MINE)

    noQuestion()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^Fills\s*1 of 1$/)
  })
})

describe('deleting a swapped routine', () => {
  it('W15: deletes its swap with it, as a delete made from the account’s version, after the usual warning', async () => {
    const { made } = await routineSwapped()
    const { path } = open('/routines/r1')
    await tap('Open this device’s')
    await nameInEditState()

    await tap('Delete routine')
    expect(await screen.findByRole('alertdialog', { name: 'Delete "Renamed here"?' })).toBeTruthy()
    await tap('Delete routine')

    expect(held()).toMatchObject({ state: 'unsent', doc: null, base: accountsVersion(made) })
    expect(await screen.findByRole('button', { name: 'New routine' })).toBeTruthy()
    expect(path()).toBe('/routines')
    expect(screen.queryByRole('link', { name: /Renamed/ })).toBeNull()
  })

  it('W15: with no account’s version it is the plain removal of the record', async () => {
    await routineSwappedAlone()
    open('/routines/r1')
    await tap('Open this device’s')
    await nameInEditState()

    await tap('Delete routine')
    await screen.findByRole('alertdialog', { name: 'Delete "Renamed here"?' })
    await tap('Delete routine')

    expect(await screen.findByRole('button', { name: 'New routine' })).toBeTruthy()
    expect(held()).toBeUndefined()
  })
})

/** The swap the routine has now. */
function swapNow() {
  const made = held()
  if (made?.state !== 'swapped') throw new Error(`The routine is ${made?.state ?? 'not there'}, not swapped`)
  return made
}
const rename = async (to: string) => {
  const name = await screen.findByRole('textbox', { name: 'Routine name' })
  await userEvent.clear(name)
  await userEvent.type(name, to)
}
/** Counts the dialogs that are drawn from now on, also one that is gone again at once. */
function dialogsDrawn() {
  const added: Node[] = []
  const observer = new MutationObserver((changes) => added.push(...changes.flatMap(({ addedNodes }) => [...addedNodes])))
  observer.observe(document.body, { childList: true, subtree: true })
  return () => added.filter((node) => node instanceof HTMLElement && node.role === 'dialog').length
}
/** Another tab discards the routine's swap. */
const discardedInAnotherTab = async () => {
  const tab = await otherTab()
  tab.change(discarding(FILLS))
  await heardFrom(tab)
}

/**
 * The app is at `url`, and this device has renamed the routine to ‘Renamed here’. The other device has
 * changed it too, to ‘Renamed there’, or has deleted it: the next sync run sets this device's version aside.
 */
async function renamedAgainst(theirs: typeof THEIRS | null, url: string) {
  const devices = await withFills()
  await changedElsewhere(devices, FILLS, theirs)
  devices.here.save(FILLS, MINE)
  return { ...devices, ...open(url) }
}
/** The routine has become swapped under its open edit state. */
async function swappedUnderEditState(theirs: typeof THEIRS | null = THEIRS) {
  const opened = await renamedAgainst(theirs, '/routines/r1/edit')
  expect(await nameInEditState()).toBe('Renamed here')
  noQuestion()
  await opened.run()
  return { ...opened, made: swapNow() }
}
/** The edit state's next save is an ordinary one: an unsent change made from the account's version, and no swap. */
async function nextSaveIsOrdinary(made: DeviceRecord) {
  await rename('Renamed once more')
  await tap('Save')
  expect(held()).toMatchObject({ state: 'unsent', base: accountsVersion(made), doc: { name: 'Renamed once more' } })
  expect(await screen.findByRole('button', { name: 'Practise' })).toBeTruthy()
  noQuestion()
}

describe('a routine that becomes swapped while its edit state is open', () => {
  it('W12: the question appears there at once', async () => {
    const { path } = await swappedUnderEditState()

    expect(choices(await question(ASKED))).toEqual(['Open the account’s', 'Open this device’s', 'Discard this device’s'])
    expect(path()).toBe('/routines/r1/edit')
  })

  it('W12: the question appears there when it was another tab that ran the sync', async () => {
    const { runInAnotherTab } = await renamedAgainst(THEIRS, '/routines/r1/edit')
    await nameInEditState()

    await runInAnotherTab()

    expect(await question(ASKED)).toBeTruthy()
    const made = swapNow()
    await tap('Open this device’s')
    await nextSaveIsOrdinary(made)
  })

  it('W12: “Open this device’s” leaves the edit state as it is, its content now unsaved changes on top of the account’s version', async () => {
    const { run } = await renamedAgainst(THEIRS, '/routines/r1/edit')
    await rename('Renamed here, twice')
    await run()
    const made = swapNow()

    await tap('Open this device’s')

    noQuestion()
    expect(await nameInEditState()).toBe('Renamed here, twice')
    expect(itemsInEditState()).toHaveLength(2)
    expect(held()).toBe(made)
    await tap('Save')
    expect(held()).toMatchObject({ state: 'unsent', base: accountsVersion(made), doc: { ...MINE, name: 'Renamed here, twice' } })
    noQuestion()
  })

  it('W12: after “Open this device’s” leaving asks about unsaved changes although nothing was changed since, and keeps the swap', async () => {
    const { made } = await swappedUnderEditState()
    await tap('Open this device’s')

    await tap('Metronome', 'link')
    expect(await screen.findByRole('alertdialog', { name: 'Discard your changes?' })).toBeTruthy()
    await tap('Discard')

    expect(held()).toBe(made)
  })

  it('W12: “Open the account’s” shows the account’s version, and the swap stays until the next save, which is an ordinary one', async () => {
    const { made } = await swappedUnderEditState()

    await tap('Open the account’s')

    expect(await nameInEditState()).toBe('Renamed there')
    expect(itemsInEditState()).toHaveLength(1)
    noQuestion()
    expect(held()).toBe(made)
    await nextSaveIsOrdinary(made)
  })

  it('W12: “Discard this device’s” ends the swap and shows the account’s version, and the next save is an ordinary one', async () => {
    const { made } = await swappedUnderEditState()

    await tap('Discard this device’s')

    expect(await nameInEditState()).toBe('Renamed there')
    expect(itemsInEditState()).toHaveLength(1)
    noQuestion()
    expect(held()).toMatchObject({ state: 'synced', base: accountsVersion(made), doc: THEIRS })
    await nextSaveIsOrdinary(made)
  })

  it('W12: closing the question without choosing counts as “Open this device’s”', async () => {
    const { made, path } = await swappedUnderEditState()
    await question(ASKED)

    await userEvent.keyboard('{Escape}')

    noQuestion()
    expect(path()).toBe('/routines/r1/edit')
    expect(await nameInEditState()).toBe('Renamed here')
    await tap('Save')
    expect(held()).toMatchObject({ state: 'unsent', base: accountsVersion(made), doc: MINE })
  })

  it('W12: with no account’s version “Open this device’s” leaves the edit state as it is, and saving brings the routine back', async () => {
    const { path } = await swappedUnderEditState(null)

    expect(choices(await question(ASKED_DELETED))).toEqual(['Open this device’s', 'Discard this device’s'])
    await tap('Open this device’s')
    expect(await nameInEditState()).toBe('Renamed here')
    await tap('Save')

    expect(held()).toMatchObject({ state: 'unsent', base: null, doc: MINE })
    expect(await screen.findByRole('button', { name: 'Practise' })).toBeTruthy()
    expect(path()).toBe('/routines/r1')
    noQuestion()
  })

  it('W12: with no account’s version “Discard this device’s” removes the record and returns to the catalog, also from an edit state with unsaved changes', async () => {
    const { run, path } = await renamedAgainst(null, '/routines/r1/edit')
    await rename('Renamed here, twice')
    await run()

    await tap('Discard this device’s')

    expect(await screen.findByRole('button', { name: 'New routine' })).toBeTruthy()
    expect(path()).toBe('/routines')
    expect(held()).toBeUndefined()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('Y12: a version that arrives while the edit state is open changes nothing there and asks nothing', async () => {
    const devices = await withFills()
    open('/routines/r1/edit')
    await rename('Renamed here')
    await changedElsewhere(devices, FILLS, THEIRS)

    await devices.run()

    expect(held()).toMatchObject({ state: 'synced', doc: THEIRS })
    noQuestion()
    expect(await nameInEditState()).toBe('Renamed here')
    expect(itemsInEditState()).toHaveLength(1)
  })

  it('W12: the edit state’s own Save onto a version that arrived meanwhile is set aside, and the read view it leads to asks at once', async () => {
    const devices = await withFills()
    const { path } = open('/routines/r1/edit')
    await rename('Renamed here')
    await changedElsewhere(devices, FILLS, THEIRS)
    await devices.run()

    const drawn = dialogsDrawn()
    await tap('Save')

    expect(await question(ASKED)).toBeTruthy()
    expect(path()).toBe('/routines/r1')
    // Asked once, by the read view: the edit state is gone by then.
    expect(drawn()).toBe(1)
    const made = swapNow()
    await tap('Open this device’s')
    expect(await nameInEditState()).toBe('Renamed here')
    await nextSaveIsOrdinary(made)
  })

  it('W12: a question that goes away because the swap ended in another tab leaves the edit state as it is', async () => {
    await swappedUnderEditState()
    await question(ASKED)

    await discardedInAnotherTab()

    noQuestion()
    expect(await nameInEditState()).toBe('Renamed here')
  })
})

describe('a routine that becomes swapped while its read view is open', () => {
  it('W13: the read view shows the account’s version and asks nothing until the routine is opened again', async () => {
    const { run } = await renamedAgainst(THEIRS, '/routines/r1')
    expect(await screen.findByRole('heading', { name: 'Renamed here' })).toBeTruthy()

    await run()

    expect(await screen.findByRole('heading', { name: 'Renamed there' })).toBeTruthy()
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 60]'])
    noQuestion()
    await tap('Back to Routines', 'link')
    await tap(/^Renamed there/, 'link')
    expect(await question(ASKED)).toBeTruthy()
  })

  it('W13: Edit from there asks: nobody has answered for the swap yet', async () => {
    const { run } = await renamedAgainst(THEIRS, '/routines/r1')
    await run()

    await tap('Edit')

    expect(await question(ASKED)).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: 'Routine name' })).toBeNull()
  })

  it('W13: an answer holds for the swap it was given for: Edit asks when the routine has got another one since', async () => {
    const devices = await routineSwapped()
    open('/routines/r1')
    await tap('Open the account’s')
    // Another tab saves the swap, and the next run sets that save aside: another device was faster again.
    await swapped(devices, FILLS, routine('r1', 'Renamed there again'), routine('r1', 'Renamed here again'))
    noQuestion()

    await tap('Edit')

    expect(await question(asksAbout('Renamed there again'))).toBeTruthy()
  })

  it('W13: a question that goes away because the swap ended in another tab leaves the read view', async () => {
    await routineSwapped()
    const { path } = open('/routines/r1')
    await question(ASKED)

    await discardedInAnotherTab()

    noQuestion()
    expect(await screen.findByRole('heading', { name: 'Renamed there' })).toBeTruthy()
    expect(path()).toBe('/routines/r1')
  })
})
