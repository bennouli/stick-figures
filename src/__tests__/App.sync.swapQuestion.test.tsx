import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newSheetExercise } from '../editor/sheet'
import type { RoutineItem } from '../routines/model'
import { deviceStore } from '../store/deviceStore'
import { heldAt } from '../store/held'
import type { RecordKey } from '../store/record'
import { open, tap } from '../test/app'
import { routine, stored } from '../test/routines'
import { SAVED, swapped, twoDevices } from '../test/swaps'
import { create } from '../test/sync.contract'

// The swap question for an exercise (rules W4 to W11 and W15 to W17), with the real editor and a swap that
// two devices made on the stand-in server. alphaTab does not run in jsdom, so there is no notation.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetSurface', () => ({ SheetSurface: () => null }))

beforeEach(() => localStorage.clear())

const MARK = 'Unsent version on this device'
const FILL: RecordKey = { kind: 'exercise', id: 'own-1' }
/** An exercise as the sheet editor stores it, with a bar to write into. */
const sheet = (title: string, id = 'own-1') => ({ exercise: { ...newSheetExercise(id), title } })
const item = (id: string, exerciseId: string): RoutineItem => ({ id, exerciseId, tempo: 60 })
const held = (key: RecordKey = FILL) => heldAt(deviceStore().records(), key)
/** A time as the browser writes a date and a time of its own accord. */
const written = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

const ASKED = '‘Edited there’ has a version on this device that was never sent'
const ASKED_DELETED = '‘Edited here’ was deleted on another device. This device has a version that was never sent.'
const question = (name = ASKED) => screen.findByRole('dialog', { name })
const noQuestion = () => expect(screen.queryByRole('dialog')).toBeNull()
/** The title of the exercise the editor shows, once the editor is there. */
const titleInEditor = async () => {
  await tap('Exercise settings')
  const title = (await screen.findByRole<HTMLInputElement>('textbox', { name: 'Title' })).value
  await tap('Done')
  return title
}
const choices = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByRole('button')
    .map((button) => button.textContent)
    .filter((text) => text !== 'Close')

const FILLS = create('routine', 'r1', routine('r1', 'Fills', item('i1', 'own-1'), item('i2', 'shuffle')))
/** The account's fill on two devices, with the routines that use it. */
const withFill = (...usedBy: (typeof FILLS)[]) => twoDevices(create('exercise', 'own-1', sheet('My fill')), ...usedBy)

/** The fill is swapped: edited on the other device, which the account has, and edited here, which is set aside. */
async function fillSwapped(...usedBy: (typeof FILLS)[]) {
  const devices = await withFill(...usedBy)
  return { ...devices, made: await swapped(devices, FILL, sheet('Edited there'), sheet('Edited here')) }
}
/** The fill is swapped with no account's version: deleted on the other device, and edited here. */
async function fillSwappedAlone({ daysLater = 0, usedBy = [] as (typeof FILLS)[] } = {}) {
  const devices = await withFill(...usedBy)
  return { ...devices, made: await swapped(devices, FILL, null, sheet('Edited here'), daysLater) }
}
/** The version the account has of the fill, as the swap holds it. */
const accountsVersion = (made: Awaited<ReturnType<typeof swapped>>) => (made.state === 'swapped' ? made.account?.version : undefined)

describe('opening a swapped exercise in the editor', () => {
  it('W4: the Edit button asks the question before the editor shows anything', async () => {
    await fillSwapped()
    const { path } = open('/exercises/own-1')

    await tap('Edit')

    expect(await question()).toBeTruthy()
    expect(path()).toBe('/editor/own-1')
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Kick' })).toBeNull()
  })

  it('W4: the address asks the question before the editor shows anything', async () => {
    await fillSwapped()
    open('/editor/own-1')

    expect(choices(await question())).toEqual(['Open the account’s', 'Open this device’s', 'Discard this device’s'])
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Kick' })).toBeNull()
  })

  it('W16: the question shows when each of the two versions was saved', async () => {
    await fillSwapped()
    open('/editor/own-1')

    const rows = within(await question())
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling?.textContent])
    expect(rows).toEqual([
      ['In your account', written(SAVED.inAccount)],
      ['On this device', `${written(SAVED.onDevice)} not sent`],
    ])
  })

  it('W5: “Open the account’s” opens the editor with the account’s version, and the swap and the mark remain', async () => {
    const { made } = await fillSwapped()
    open('/editor/own-1')

    await tap('Open the account’s')

    expect(await titleInEditor()).toBe('Edited there')
    noQuestion()
    expect(held()).toEqual(made)
    await tap('Close editor')
    expect(await screen.findByRole('button', { name: `Edited there ${MARK}` })).toBeTruthy()
  })

  it('W6: “Open this device’s” opens the editor with the swap as unsaved changes on top of the account’s version: Save is there at once and stores it', async () => {
    const { made } = await fillSwapped()
    open('/editor/own-1')

    await tap('Open this device’s')

    expect(await titleInEditor()).toBe('Edited here')
    expect(held()).toEqual(made)
    await tap('Save')
    // W7: the saved content is an unsent change made from the account's version that the question showed.
    expect(held()).toMatchObject({ state: 'unsent', base: accountsVersion(made), doc: { exercise: { title: 'Edited here' } } })
    expect(await screen.findByRole('button', { name: 'Saved ✓' })).toBeTruthy()
  })

  it('W6: leaving asks about unsaved changes as it always does, and leaving keeps the swap', async () => {
    const { made } = await fillSwapped()
    const { path } = open('/editor/own-1')
    await tap('Open this device’s')

    await tap('Close editor')

    expect(await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeTruthy()
    await tap('Discard')
    expect(path()).toBe('/exercises/own-1')
    expect(held()).toEqual(made)
    expect(await screen.findByRole('button', { name: `Edited there ${MARK}` })).toBeTruthy()
  })

  it('W7: saving a change from “Open the account’s” ends the swap: an unsent change made from the account’s version that the question showed', async () => {
    const { made } = await fillSwapped()
    open('/editor/own-1')
    await tap('Open the account’s')

    await tap('Kick')
    await tap('Save')

    expect(held()).toMatchObject({ state: 'unsent', base: accountsVersion(made), doc: { exercise: { title: 'Edited there' } } })
    noQuestion()
    await tap('Close editor')
    expect(await screen.findByRole('button', { name: 'Edited there' })).toBeTruthy()
  })

  it('W7: saving the account’s version without changing it stores nothing, and the swap stays (rule Y17)', async () => {
    const { made } = await fillSwapped()
    open('/editor/own-1')
    await tap('Open the account’s')

    await tap('Save')

    expect(await screen.findByRole('button', { name: 'Saved ✓' })).toBeTruthy()
    expect(held()).toBe(made)
    noQuestion()
  })

  it('W8: “Discard this device’s” ends the swap and opens the editor with the account’s version', async () => {
    const { made } = await fillSwapped()
    open('/editor/own-1')

    await tap('Discard this device’s')

    expect(await titleInEditor()).toBe('Edited there')
    expect(held()).toMatchObject({ state: 'synced', base: accountsVersion(made), doc: { exercise: { title: 'Edited there' } } })
    // The editor's next save is an ordinary one.
    await tap('Kick')
    await tap('Save')
    expect(held()).toMatchObject({ state: 'unsent', base: accountsVersion(made) })
    noQuestion()
    await tap('Close editor')
    expect(await screen.findByRole('button', { name: 'Edited there' })).toBeTruthy()
  })

  it('W10: Escape closes the question, returns to the Exercises list with nothing selected, and changes nothing', async () => {
    const { made } = await fillSwapped()
    const { path } = open('/editor/own-1')
    await question()

    await userEvent.keyboard('{Escape}')

    expect(await screen.findByRole('button', { name: `Edited there ${MARK}` })).toBeTruthy()
    expect(path()).toBe('/exercises')
    noQuestion()
    expect(held()).toBe(made)
  })

  it('W10: going back closes the question and changes nothing', async () => {
    const { made } = await fillSwapped()
    const { path, back } = open('/exercises/own-1')
    await tap('Edit')
    await question()

    await back()

    expect(path()).toBe('/exercises/own-1')
    noQuestion()
    expect(held()).toBe(made)
    expect(await screen.findByRole('button', { name: `Edited there ${MARK}` })).toBeTruthy()
  })

  it('W17: saving as a new copy, from an editor opened through the question, makes a new exercise and leaves the swap as it is', async () => {
    const { made } = await fillSwapped(FILLS)
    const { path } = open('/editor/own-1')
    await tap('Open this device’s')

    // A routine uses the exercise, so Save asks first.
    await tap('Save')
    await tap('Save as a new copy')

    const copy: RecordKey = { kind: 'exercise', id: path().replace('/editor/', '') }
    expect(copy.id).not.toBe('own-1')
    expect(held(copy)).toMatchObject({ state: 'unsent', base: null, doc: { exercise: { id: copy.id, title: 'Edited here' } } })
    expect(held()).toEqual(made)
    noQuestion()
  })
})

describe('a swapped exercise with no account’s version', () => {
  it('W9: its question says that it was deleted on another device, with the time of that, and offers two choices', async () => {
    await fillSwappedAlone()
    open('/editor/own-1')

    const dialog = await question(ASKED_DELETED)
    expect(choices(dialog)).toEqual(['Open this device’s', 'Discard this device’s'])
    expect(
      within(dialog)
        .getAllByRole('term')
        .map((term) => [term.textContent, term.nextElementSibling?.textContent]),
    ).toEqual([
      ['Deleted', written(SAVED.inAccount)],
      ['On this device', `${written(SAVED.onDevice)} not sent`],
    ])
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  it('W9: the question says no time for the delete when the account has no trace of it left', async () => {
    await fillSwappedAlone({ daysLater: 31 })
    open('/editor/own-1')

    expect(within(await question(ASKED_DELETED)).getAllByRole('term')).toHaveLength(1)
  })

  it('W9: “Open this device’s” opens the swap, and saving brings the exercise back, with its items in the routines (rule E5)', async () => {
    await fillSwappedAlone({ usedBy: [FILLS] })
    const { path } = open('/editor/own-1')

    await tap('Open this device’s')
    expect(await titleInEditor()).toBe('Edited here')
    // The routine still has its item, which is hidden: saving shows it again, so Save asks first as for any exercise in a routine.
    await tap('Save')
    await tap('Overwrite')

    // W7: a new record, because the account's version was a deleted one.
    expect(held()).toMatchObject({ state: 'unsent', base: null, doc: { exercise: { title: 'Edited here' } } })
    noQuestion()
    await tap('Close editor')
    expect(path()).toBe('/exercises/own-1')
    expect(await screen.findByRole('button', { name: 'Edited here' })).toBeTruthy()
    await tap('Routines', 'link')
    expect(await screen.findByRole('link', { name: /^Fills\s*2 exercises$/ })).toBeTruthy()
    expect(stored()[0].items.map(({ id }) => id)).toEqual(['i1', 'i2'])
  })

  it('W9: “Discard this device’s” removes the record and returns to the list', async () => {
    await fillSwappedAlone()
    const { path } = open('/editor/own-1')

    await tap('Discard this device’s')

    expect(await screen.findByText(/Nothing yet/)).toBeTruthy()
    expect(path()).toBe('/exercises')
    expect(held()).toBeUndefined()
    noQuestion()
  })

  it('W11: selecting it in the list asks the question of rule W9, because there is nothing to look at', async () => {
    const { made } = await fillSwappedAlone()
    open('/exercises')

    await tap(`Edited here ${MARK}`)

    expect(choices(await question(ASKED_DELETED))).toEqual(['Open this device’s', 'Discard this device’s'])
    expect(held()).toBe(made)
  })

  it('W10: closing its question returns to the Exercises list and changes nothing', async () => {
    const { made } = await fillSwappedAlone()
    const { path } = open('/exercises')
    await tap(`Edited here ${MARK}`)
    await question(ASKED_DELETED)

    await userEvent.keyboard('{Escape}')

    expect(await screen.findByRole('button', { name: `Edited here ${MARK}` })).toBeTruthy()
    expect(path()).toBe('/exercises')
    expect(held()).toBe(made)
  })
})

describe('deleting a swapped exercise', () => {
  it('W15: deletes its swap with it, as a delete made from the account’s version, after the usual warning', async () => {
    const { made } = await fillSwapped(FILLS)
    open('/exercises/own-1')

    await tap('Delete')
    expect(await screen.findByRole('alertdialog', { name: 'Delete "Edited there"?' })).toBeTruthy()
    await tap('Delete exercise')

    expect(held()).toMatchObject({ state: 'unsent', doc: null, base: accountsVersion(made) })
    expect(screen.queryByRole('button', { name: /Edited there/ })).toBeNull()
    expect(screen.queryByRole('img', { name: MARK })).toBeNull()
  })
})
