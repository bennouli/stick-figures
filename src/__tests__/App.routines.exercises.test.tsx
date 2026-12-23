import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoutineItem } from '../routines/model'
import { aMoment, notices, open, tap } from '../test/app'
import { elsewhere, own, routine, store, stored, storedOwn as storedExercises, storeOwn, unheard, whenStored } from '../test/routines'
import { shownAgain } from '../test/tabs'

// What happens to routines when an exercise they use goes: deleted by the user, or missing from the store.
// alphaTab does not run in jsdom, so the notation is a line that says which exercise was asked for.
vi.mock('../components/LazyScore', async () => ({ LazyScore: (await import('../test/notation')).NotationLine }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

const item = (id: string, exerciseId: string): RoutineItem => ({ id, exerciseId, tempo: 60 })
/** The ids of the user's own exercises that are stored. */
const storedOwn = () => storedExercises().map((o) => o.exercise.id)

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const warning = () => screen.queryByRole('alertdialog')

describe('deleting an exercise', () => {
  beforeEach(() => storeOwn(own('own-1', 'My fill'), own('own-2', 'My groove')))

  it('that no routine uses deletes it at once, with no question', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-2')))
    open('/exercises/own-1')
    await tap('Delete')
    expect(warning()).toBeNull()
    expect(storedOwn()).toEqual(['own-2'])
    expect(screen.queryByRole('button', { name: 'My fill' })).toBeNull()
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i1', 'own-2'))])
  })

  it('that routines use asks first, and lists those routines, each once', async () => {
    store(
      routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle'), item('i3', 'own-1')),
      routine('r2', 'Grooves', item('i4', 'own-2')),
      routine('r3', '', item('i5', 'own-1')),
    )
    open('/exercises/own-1')
    await tap('Delete')
    const question = await screen.findByRole('alertdialog', { name: 'Delete "My fill"?' })
    expect(within(question).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['Warm-up', 'Untitled'])
    // Nothing goes before the answer.
    expect(storedOwn()).toEqual(['own-1', 'own-2'])
    expect(stored()[0].items).toHaveLength(3)
  })

  it('names the routines in what the warning says, so a screen reader reads them with the question', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-1')))
    open('/exercises/own-1')
    await tap('Delete')
    const question = await screen.findByRole('alertdialog')
    const said = document.getElementById(question.getAttribute('aria-describedby') ?? '')
    expect(said?.textContent).toBe('The exercise goes, also from the routine that uses it:Warm-upThe routine itself stays.')
  })

  it('Cancel changes nothing', async () => {
    const routines = [routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle'))]
    store(...routines)
    open('/exercises/own-1')
    await tap('Delete')
    await tap('Cancel')
    expect(warning()).toBeNull()
    expect(storedOwn()).toEqual(['own-1', 'own-2'])
    expect(stored()).toEqual(routines)
    expect(screen.getByRole('heading', { name: 'My fill' })).toBeTruthy()
  })

  it('confirming deletes the exercise and every one of its items; the other items and an emptied routine stay', async () => {
    store(
      routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle'), item('i3', 'own-1'), item('i4', 'own-2')),
      routine('r2', 'Grooves', item('i5', 'own-2')),
      routine('r3', 'Only fills', item('i6', 'own-1'), item('i7', 'own-1')),
    )
    open('/exercises/own-1')
    await tap('Delete')
    await tap('Delete exercise')
    expect(warning()).toBeNull()
    expect(storedOwn()).toEqual(['own-2'])
    expect(screen.queryByRole('button', { name: 'My fill' })).toBeNull()
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i2', 'shuffle'), item('i4', 'own-2')), routine('r2', 'Grooves', item('i5', 'own-2')), routine('r3', 'Only fills')])

    await tap('Routines', 'link')
    expect(screen.getByRole('link', { name: /^Warm-up\s*2 exercises$/ }).textContent).toContain('1. Shuffle[notation: Shuffle at 60]2. My groove[notation: My groove at 60]')
    expect(screen.getByRole('link', { name: /^Only fills\s*0 exercises$/ }).textContent).toContain('Empty routine')
  })

  // Before the device store this pinned that the exercises were written to localStorage before the
  // routines. Rule D3 takes its place: both changes are in the store at once and are still there later.
  it('D3: is stored, with its items gone from the routines: neither is back after a reload', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')))
    const { reload } = open('/exercises/own-1')
    await tap('Delete')
    await tap('Delete exercise')
    expect(storedOwn()).toEqual(['own-2'])
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i2', 'shuffle'))])
    await reload()
    expect(storedOwn()).toEqual(['own-2'])
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i2', 'shuffle'))])
  })

  it('D11: takes it out of the routines as IndexedDB holds them, not as this tab last saw them', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')))
    open('/exercises/own-1')
    // Another tab renames the routine and adds the exercise once more, and this tab has not heard of it.
    await unheard(() => store(routine('r1', 'Evening', item('i1', 'own-1'), item('i2', 'shuffle'), item('i3', 'own-1'))))
    await tap('Delete')
    await tap('Delete exercise')
    await whenStored()
    expect(storedOwn()).toEqual(['own-2'])
    expect(stored()).toEqual([routine('r1', 'Evening', item('i2', 'shuffle'))])
  })
})

const tile = (name: RegExp) => screen.getByRole('link', { name })

describe('an item whose exercise cannot be found', () => {
  it('is dropped when the app starts, and its routine is written back without it', () => {
    store(routine('r1', 'Warm-up', item('i1', 'gone'), item('i2', 'shuffle'), item('i3', 'gone')), routine('r2', 'Grooves', item('i4', 'paradiddle')))
    open('/routines')
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i2', 'shuffle')), routine('r2', 'Grooves', item('i4', 'paradiddle'))])
    expect(tile(/^Warm-up\s*1 exercise$/).textContent).toContain('1. Shuffle[notation: Shuffle at 60]')
  })

  it('leaves a routine that loses its last item in place, shown as empty', () => {
    store(routine('r1', 'Warm-up', item('i1', 'gone')))
    open('/routines')
    expect(stored()).toEqual([routine('r1', 'Warm-up')])
    expect(tile(/^Warm-up\s*0 exercises$/).textContent).toContain('Empty routine')
  })

  it('is not counted any more by what Delete routine says', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'gone'), item('i2', 'shuffle'), item('i3', 'paradiddle')))
    open('/routines/r1/edit')
    await tap('Delete routine')
    expect((await screen.findByRole('alertdialog', { name: 'Delete "Warm-up"?' })).textContent).toContain('The routine and its 2 exercises go.')
  })

  it('is not counted by what Delete routine says either when its exercise went while the routine was being edited', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle'), item('i3', 'paradiddle')))
    open('/routines/r1/edit')
    await elsewhere(() => storeOwn())
    await tap('Delete routine')
    expect((await screen.findByRole('alertdialog', { name: 'Delete "Warm-up"?' })).textContent).toContain('The routine and its 2 exercises go.')
  })

  it('goes without a word: nothing is shown, logged or sent', async () => {
    const logged = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => vi.spyOn(console, level))
    // The two ways a page sends something by itself. jsdom has no sendBeacon of its own.
    const sent = [vi.fn(), vi.fn()]
    vi.stubGlobal('fetch', sent[0])
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { sendBeacon: sent[1] }))
    store(routine('r1', 'Warm-up', item('i1', 'gone'), item('i2', 'shuffle')))
    open('/routines/r1')
    expect(stored()[0].items).toEqual([item('i2', 'shuffle')])
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    // Nor does a notice follow, once the routine is written back.
    await whenStored()
    await aMoment()
    expect(notices()).toEqual([])
    for (const call of [...logged, ...sent]) expect(call).not.toHaveBeenCalled()
  })

  it('is dropped as soon as its exercise goes from the store in another tab; the routine stays', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')), routine('r2', 'Only fills', item('i3', 'own-1')))
    open('/routines')
    expect(tile(/^Warm-up\s*2 exercises$/)).toBeTruthy()
    await elsewhere(() => storeOwn())
    expect(tile(/^Warm-up\s*1 exercise$/).textContent).toContain('1. Shuffle[notation: Shuffle at 60]')
    expect(tile(/^Only fills\s*0 exercises$/)).toBeTruthy()
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i2', 'shuffle')), routine('r2', 'Only fills')])
  })

  it('is not stored again by a Save from an edit state that began before its exercise went', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')))
    open('/routines/r1/edit')
    // Another tab deletes the exercise, and with it the item.
    await elsewhere(() => {
      storeOwn()
      store(routine('r1', 'Warm-up', item('i2', 'shuffle')))
    })
    await tap('Save')
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i2', 'shuffle'))])
    expect(screen.getByRole('article').textContent).toContain('1. Shuffle[notation: Shuffle at 60]')
  })
})

// Before the device store each of the two lists was read from localStorage when a `storage` event for its
// key arrived, so a tab that had been asleep had two lists of different ages for a moment, and these tests
// pinned what it did then. The device store reads everything in one go, and a tab that is behind makes its
// changes to the records as IndexedDB holds them (rule D11). That is what they pin now.
describe('a tab that is behind', () => {
  it('D11: keeps an item that only it is missing the exercise of, and draws it once it has caught up', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-1')))
    // Another tab saves the exercise and renames the routine. This tab starts without having heard of it.
    await unheard(() => {
      storeOwn(own('own-1', 'My fill'))
      store(routine('r1', 'Evening', item('i1', 'own-1')))
    })
    open('/routines')
    // What this tab remembers has no such exercise, so it shows the routine without the item for now.
    expect(tile(/^Warm-up\s*0 exercises$/)).toBeTruthy()
    await whenStored()
    expect(stored()).toEqual([routine('r1', 'Evening', item('i1', 'own-1'))])
    expect(tile(/^Evening\s*1 exercise$/).textContent).toContain('1. My fill[notation: My fill at 60]')
    expect(storedOwn()).toEqual(['own-1'])
  })

  it('D11: reads the store when it is shown again after it was asleep, and drops from the routines as IndexedDB holds them', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')))
    open('/routines')
    // While this tab is asleep another one deletes the exercise and renames the routine, and leaves the item.
    await unheard(() => {
      storeOwn()
      store(routine('r1', 'Evening', item('i1', 'own-1'), item('i2', 'shuffle')))
    })
    expect(tile(/^Warm-up\s*2 exercises$/)).toBeTruthy()
    await shownAgain()
    expect(stored()).toEqual([routine('r1', 'Evening', item('i2', 'shuffle'))])
    expect(tile(/^Evening\s*1 exercise$/)).toBeTruthy()
    await whenStored()
    expect(stored()).toEqual([routine('r1', 'Evening', item('i2', 'shuffle'))])
  })

  it('D4: follows another tab that deleted everything: it keeps neither the exercises nor the routines to write them back later', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')))
    const { reload } = open('/routines')
    await elsewhere(() => {
      storeOwn()
      store()
    })
    expect(screen.queryByRole('link', { name: /^Warm-up/ })).toBeNull()
    expect(stored()).toEqual([])
    expect(storedOwn()).toEqual([])
    // A routine made now is the only one, and it is written with nothing that points at a lost exercise.
    await tap('New routine')
    await tap('Save')
    expect(stored()).toEqual([{ id: expect.any(String), name: 'New routine', items: [] }])
    expect(storedOwn()).toEqual([])
    await tap('Exercises', 'link')
    expect(screen.queryByRole('button', { name: 'My fill' })).toBeNull()
    await reload()
    expect(stored()).toHaveLength(1)
    expect(storedOwn()).toEqual([])
  })
})
