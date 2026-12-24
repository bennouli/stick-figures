import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newSheetExercise } from '../editor/sheet'
import { deviceStore } from '../store/deviceStore'
import { button, open, tap } from '../test/app'
import { breakableConnection, newerVersion, recordsIn } from '../test/connection'
import { routine, store, storeOwn, whenStored } from '../test/routines'

// Editing in a tab whose database a newer version of the app has: nothing is saved there any more, and
// nothing says that it was (rule D8). The editor is the real one, without its notation: alphaTab does not
// run in jsdom.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetSurface', () => ({ SheetSurface: () => null }))

/** Whether the browser asks before the page is reloaded or closed. */
function reloadIsAskedAbout() {
  const leaving = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(leaving)
  return leaving.defaultPrevented
}

/** A newer version of the app takes the database, and this tab says so. Gives the database as that version has it. */
async function becomesOutdated() {
  const newer = await act(newerVersion)
  await screen.findByRole('alert')
  return newer
}

const name = () => screen.findByRole<HTMLInputElement>('textbox', { name: 'Routine name' })

beforeEach(() => {
  storeOwn({ exercise: { ...newSheetExercise('own-1'), title: 'My fill' } })
  return whenStored()
})
afterEach(() => vi.restoreAllMocks())

describe('the exercise editor in a tab that is outdated', () => {
  it('D8: Save is off, what was changed stays unsaved, and leaving or reloading asks', async () => {
    const { path } = open('/editor/own-1')
    await tap('Kick')
    const newer = await becomesOutdated()

    expect(button('Save').disabled).toBe(true)
    await tap('Save')

    expect(button('Save').textContent).toBe('Save')
    expect(reloadIsAskedAbout()).toBe(true)
    await tap('Close editor')
    expect(await screen.findByRole('alertdialog')).toBeTruthy()
    expect(path()).toBe('/editor/own-1')
    expect(JSON.stringify(await recordsIn(newer))).not.toContain('kick')
  })

  it('D8: what was saved before that is stored, and nothing is asked about it', async () => {
    open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    const newer = await becomesOutdated()

    expect(button('Saved ✓').disabled).toBe(true)
    expect(reloadIsAskedAbout()).toBe(false)
    expect(JSON.stringify(await recordsIn(newer))).toContain('kick')
  })

  it('D8: the question whether to overwrite or to save a copy goes, since neither saves anything any more', async () => {
    store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'own-1', tempo: 60 }))
    const { path } = open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    expect(await screen.findByRole('button', { name: 'Overwrite' })).toBeTruthy()

    await becomesOutdated()

    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(button('Save').disabled).toBe(true)
    expect(reloadIsAskedAbout()).toBe(true)
    expect(path()).toBe('/editor/own-1')
  })
})

describe('a routine’s edit state in a tab that is outdated', () => {
  it('D8: Save is off, what was changed stays unsaved, and leaving or reloading asks', async () => {
    store(routine('r1', 'Warm-up'))
    const { path } = open('/routines/r1/edit')
    await userEvent.type(await name(), ' two')
    const newer = await becomesOutdated()

    expect(button('Save').disabled).toBe(true)
    await tap('Save')

    expect(path()).toBe('/routines/r1/edit')
    expect((await name()).value).toBe('Warm-up two')
    expect(reloadIsAskedAbout()).toBe(true)
    await tap('Cancel')
    expect(await screen.findByRole('alertdialog')).toBeTruthy()
    expect(JSON.stringify(await recordsIn(newer))).not.toContain('Warm-up two')
  })
})

describe('a tab that runs from memory', () => {
  it('D8: a save counts there, in the editor and in a routine’s edit state, and waits', async () => {
    const connection = await breakableConnection()
    store(routine('r1', 'Warm-up'))
    await whenStored()
    connection.drop()
    connection.refuse()
    const { goTo, path } = open('/editor/own-1')
    await tap('Kick')
    await tap('Save')
    await whenStored()
    expect(deviceStore().mode()).toBe('memory')
    expect(button('Saved ✓').disabled).toBe(false)
    expect(reloadIsAskedAbout()).toBe(false)

    await goTo('/routines/r1/edit')
    await userEvent.type(await name(), ' two')
    expect(button('Save').disabled).toBe(false)
    await tap('Save')
    expect(path()).toBe('/routines/r1')

    connection.answer()
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    await whenStored()
    const stored = JSON.stringify([...deviceStore().records().values()])
    expect(deviceStore().mode()).toBe('stored')
    expect(stored).toContain('kick')
    expect(stored).toContain('Warm-up two')
  })
})
