import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { newSheetExercise } from '../editor/sheet'
import { deviceStore } from '../store/deviceStore'
import { saveOwn } from '../test/account'
import { aMoment, button, heading, open, tap } from '../test/app'
import { breakableConnection } from '../test/connection'
import { routine, store, stored, storedOwn, storeOwn, unheard, whenStored } from '../test/routines'
import { noQuestion } from '../test/swaps'
import { behindTab, shownAgain } from '../test/tabs'

// Editing in a tab whose saves have to wait, while another tab saves the same exercise or routine: where the
// editing goes on once the save has become one of its own (rule Y12). The editor is the real one, without its
// notation: alphaTab does not run in jsdom.
vi.mock('../components/LazyScore', () => ({ LazyScore: () => null }))
vi.mock('../editor/SheetSurface', () => ({ SheetSurface: () => null }))

afterEach(() => vi.restoreAllMocks())

/** The app's tab can store nothing from now on, until the test calls `answer`. */
async function storesNothing() {
  const connection = await breakableConnection()
  connection.drop()
  connection.refuse()
  return connection
}

describe('an exercise editor whose Save has to wait, while another tab saves the exercise', () => {
  /** The user's own exercises, each as its address in the editor, its title, and the drums in it that the tests tap. */
  const exercises = () =>
    storedOwn().map(({ exercise }) => [`/editor/${exercise.id}`, exercise.title, ['kick', 'snare'].filter((drum) => JSON.stringify(exercise).includes(drum)).join()])

  it('Y12: goes on with the exercise that the save became, without a question, and the next Save is one of that', async () => {
    storeOwn({ exercise: { ...newSheetExercise('own-1'), title: 'My fill' } })
    await whenStored()
    const connection = await storesNothing()
    const { path } = open('/editor/own-1', { strict: true })
    await tap('Kick')
    await tap('Save')
    await whenStored()
    expect(deviceStore().mode()).toBe('memory')

    connection.answer()
    await behindTab((tab) => saveOwn('own-1', 'Newer', tab))
    await shownAgain()
    await act(aMoment)

    noQuestion()
    expect(path()).toMatch(/^\/editor\/own-\w{12,14}$/)
    expect(button('Saved ✓')).toBeTruthy()
    expect(exercises()).toEqual([
      ['/editor/own-1', 'Newer', ''],
      [path(), 'My fill', 'kick'],
    ])

    await tap('Snare')
    await tap('Save')
    await whenStored()
    expect(exercises()).toEqual([
      ['/editor/own-1', 'Newer', ''],
      [path(), 'My fill', 'kick,snare'],
    ])
  })
})

describe('a routine’s edit state whose Save has to wait, while another tab saves the routine', () => {
  const rename = async (more: string) => userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), more)

  it.each([
    ['saved twice before that', true],
    ['open again when the first save is stored', false],
  ])('Y12: edited twice it becomes one routine, with what was saved last, and its read view opens: %s', async (_, bothWait) => {
    store(routine('r1', 'Warm-up'))
    await whenStored()
    const connection = await storesNothing()
    const { path } = open('/routines/r1/edit', { strict: true })
    await rename(' two')
    await tap('Save')
    await tap('Edit')
    await rename(' three')
    if (bothWait) await tap('Save')
    await whenStored()
    expect(deviceStore().mode()).toBe('memory')

    connection.answer()
    await unheard(() => store(routine('r1', 'Newer')))
    await shownAgain()
    if (!bothWait) await tap('Save')
    await whenStored()
    await act(aMoment)

    expect(path()).toMatch(/^\/routines\/routine-\w{12,14}$/)
    expect(await heading('Warm-up two three')).toBeTruthy()
    expect(stored().map(({ id, name }) => [`/routines/${id}`, name])).toEqual([
      ['/routines/r1', 'Newer'],
      [path(), 'Warm-up two three'],
    ])
  })
})
