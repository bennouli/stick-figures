import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newSheetExercise } from '../editor/sheet'
import { discarding } from '../store/held'
import type { DeviceRecord, RecordKey } from '../store/record'
import { open, tap } from '../test/app'
import { accountsVersion, asksAbout, asksAboutDeleted, changedElsewhere, choices, heldNow, MARK, noQuestion, question, swapped, twoDevices } from '../test/swaps'
import { create } from '../test/sync.contract'
import { heardFrom, otherTab } from '../test/tabs'

// An exercise that becomes swapped while its editor is open (rule W12, with rule Y12), with the real
// editor. The swap is made by a sync run that meets a conflict on the stand-in server, or by the editor's
// own save. alphaTab does not run in jsdom, so there is no notation.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetSurface', () => ({ SheetSurface: () => null }))

beforeEach(() => localStorage.clear())

const FILL: RecordKey = { kind: 'exercise', id: 'own-1' }
/** An exercise as the sheet editor stores it, with a bar to write into. */
const sheet = (title: string) => ({ exercise: { ...newSheetExercise('own-1'), title } })
const held = () => heldNow(FILL)
const withFill = () => twoDevices(create('exercise', 'own-1', sheet('My fill')))

const ASKED = asksAbout('Edited there')
const ASKED_DELETED = asksAboutDeleted('Edited here')

/** Does something with the title in the editor's settings, and gives the title as it is then. */
const inSettings = async (change: (title: HTMLInputElement) => unknown) => {
  await tap('Exercise settings')
  const title = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Title' })
  await change(title)
  const { value } = title
  await tap('Done')
  return value
}
const titleInEditor = () => inSettings(() => {})
const retitle = (to: string) =>
  inSettings(async (title) => {
    await userEvent.clear(title)
    await userEvent.type(title, to)
  })

/** The swap the fill has now. */
function swapNow() {
  const made = held()
  if (made?.state !== 'swapped') throw new Error(`The fill is ${made?.state ?? 'not there'}, not swapped`)
  return made
}

/**
 * The editor is open on the fill and has saved it as ‘Edited here’. The other device has changed the fill
 * too, to ‘Edited there’, or has deleted it: the next sync run sets the editor's save aside.
 */
async function savedAgainst(theirs: 'Edited there' | null) {
  const devices = await withFill()
  await changedElsewhere(devices, FILL, theirs === null ? null : sheet(theirs))
  const page = open('/editor/own-1')
  await retitle('Edited here')
  await tap('Save')
  noQuestion()
  return { ...devices, ...page }
}

/** The fill has become swapped under its open editor. */
async function swappedUnderTheEditor(theirs: 'Edited there' | null = 'Edited there') {
  const opened = await savedAgainst(theirs)
  await opened.run()
  return { ...opened, made: swapNow() }
}

/** The editor's next save is an ordinary one: an unsent change made from the account's version, and no swap. */
async function nextSaveIsOrdinary(made: DeviceRecord, title: string) {
  await tap('Kick')
  await tap('Save')
  expect(held()).toMatchObject({ state: 'unsent', base: accountsVersion(made), doc: { exercise: { title } } })
  noQuestion()
}

describe('an exercise that becomes swapped while its editor is open', () => {
  it('W12: the question appears there at once when a sync run sets the editor’s save aside', async () => {
    const { path } = await swappedUnderTheEditor()

    expect(choices(await question(ASKED))).toEqual(['Open the account’s', 'Open this device’s', 'Discard this device’s'])
    expect(path()).toBe('/editor/own-1')
  })

  it('W12: the question appears there when it was another tab that ran the sync', async () => {
    const { runInAnotherTab } = await savedAgainst('Edited there')

    await runInAnotherTab()

    expect(await question(ASKED)).toBeTruthy()
    const made = swapNow()
    await tap('Open this device’s')
    await nextSaveIsOrdinary(made, 'Edited here')
  })

  it('W12: “Open this device’s” leaves the editor as it is, its content now unsaved changes on top of the account’s version', async () => {
    const { made } = await swappedUnderTheEditor()

    await tap('Open this device’s')

    noQuestion()
    expect(await titleInEditor()).toBe('Edited here')
    // It is the same editor: what was done in it before can still be undone.
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(false)
    expect(held()).toBe(made)
    // Nothing was changed since the editor's own save, and yet Save has something to store.
    await tap('Save')
    expect(held()).toMatchObject({ state: 'unsent', base: accountsVersion(made), doc: { exercise: { title: 'Edited here' } } })
    noQuestion()
    await nextSaveIsOrdinary(made, 'Edited here')
  })

  it('W12: leaving after “Open this device’s” asks about unsaved changes, and keeps the swap', async () => {
    const { made } = await swappedUnderTheEditor()
    await tap('Open this device’s')

    await tap('Close editor')
    expect(await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeTruthy()
    await tap('Discard')

    expect(await screen.findByRole('button', { name: `Edited there ${MARK}` })).toBeTruthy()
    expect(held()).toBe(made)
  })

  it('W12: “Open the account’s” shows the account’s version, and the swap stays until the next save, which is an ordinary one', async () => {
    const { made } = await swappedUnderTheEditor()

    await tap('Open the account’s')

    expect(await titleInEditor()).toBe('Edited there')
    noQuestion()
    expect(held()).toBe(made)
    await nextSaveIsOrdinary(made, 'Edited there')
  })

  it('W12: “Discard this device’s” ends the swap and shows the account’s version, and the next save is an ordinary one', async () => {
    const { made } = await swappedUnderTheEditor()

    await tap('Discard this device’s')

    expect(await titleInEditor()).toBe('Edited there')
    noQuestion()
    expect(held()).toMatchObject({ state: 'synced', base: accountsVersion(made), doc: { exercise: { title: 'Edited there' } } })
    await nextSaveIsOrdinary(made, 'Edited there')
  })

  it('W12: closing the question without choosing counts as “Open this device’s”', async () => {
    const { made, path } = await swappedUnderTheEditor()
    await question(ASKED)

    await userEvent.keyboard('{Escape}')

    noQuestion()
    expect(path()).toBe('/editor/own-1')
    expect(await titleInEditor()).toBe('Edited here')
    expect(held()).toBe(made)
    await tap('Save')
    expect(held()).toMatchObject({ state: 'unsent', base: accountsVersion(made), doc: { exercise: { title: 'Edited here' } } })
    noQuestion()
  })

  it('Y12: a version that arrives while the editor is open changes nothing there and asks nothing', async () => {
    const devices = await withFill()
    open('/editor/own-1')
    await retitle('Edited here')
    await changedElsewhere(devices, FILL, sheet('Edited there'))

    await devices.run()

    expect(held()).toMatchObject({ state: 'synced', doc: { exercise: { title: 'Edited there' } } })
    noQuestion()
    expect(await titleInEditor()).toBe('Edited here')
  })

  it('W12: the editor’s own save onto a version that arrived meanwhile is set aside, and the question appears at once', async () => {
    const devices = await withFill()
    open('/editor/own-1')
    await retitle('Edited here')
    await changedElsewhere(devices, FILL, sheet('Edited there'))
    await devices.run()

    await tap('Save')

    expect(await question(ASKED)).toBeTruthy()
    const made = swapNow()
    await tap('Open this device’s')
    await nextSaveIsOrdinary(made, 'Edited here')
  })

  it('W12: the question is asked again when the record gets another swap after the answer', async () => {
    const { run, made, ...devices } = await swappedUnderTheEditor()
    await tap('Open this device’s')
    await tap('Save')
    await changedElsewhere({ ...devices, run }, FILL, sheet('Edited there again'))

    await run()

    expect(await question(asksAbout('Edited there again'))).toBeTruthy()
    expect(accountsVersion(swapNow())).toBeGreaterThan(accountsVersion(made) ?? Infinity)
  })

  it('W12: with no account’s version the question offers two choices, and “Open this device’s” leaves the editor as it is: saving brings the exercise back', async () => {
    const { path } = await swappedUnderTheEditor(null)

    expect(choices(await question(ASKED_DELETED))).toEqual(['Open this device’s', 'Discard this device’s'])
    await tap('Open this device’s')

    expect(path()).toBe('/editor/own-1')
    expect(await titleInEditor()).toBe('Edited here')
    await tap('Save')
    expect(held()).toMatchObject({ state: 'unsent', base: null, doc: { exercise: { title: 'Edited here' } } })
    noQuestion()
  })

  it('W12: with no account’s version “Discard this device’s” removes the record and returns to the list, also from an editor with unsaved changes', async () => {
    const { run, path } = await savedAgainst(null)
    await tap('Kick')
    await run()

    await tap('Discard this device’s')

    expect(await screen.findByText(/Nothing yet/)).toBeTruthy()
    expect(path()).toBe('/exercises')
    expect(held()).toBeUndefined()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})

describe('a swap that ends in another tab while its question is asked', () => {
  /** Another tab discards the fill's swap. */
  const discardedInAnotherTab = async () => {
    const tab = await otherTab()
    tab.change(discarding(FILL))
    await heardFrom(tab)
  }

  it('W12: over an open editor the question goes away and the editor stays as it is', async () => {
    await swappedUnderTheEditor()
    await question(ASKED)

    await discardedInAnotherTab()

    noQuestion()
    expect(await titleInEditor()).toBe('Edited here')
  })

  it('W10: before the editor shows anything the question goes away as if it had been closed: back to the list', async () => {
    await swapped(await withFill(), FILL, sheet('Edited there'), sheet('Edited here'))
    const { path } = open('/editor/own-1')
    await question(ASKED)

    await discardedInAnotherTab()

    noQuestion()
    expect(await screen.findByRole('button', { name: 'Edited there' })).toBeTruthy()
    expect(path()).toBe('/exercises')
  })
})
