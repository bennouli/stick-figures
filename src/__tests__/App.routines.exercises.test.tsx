import { act, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoutineItem } from '../routines/model'
import { open, tap } from '../test/app'
import { EXERCISES, own, ROUTINES, routine, store, stored, storedOwn, storeOwn } from '../test/routines'

// What happens to routines when an exercise they use goes: deleted by the user, or missing from storage.
// alphaTab does not run in jsdom, so the notation is a line that says which exercise was asked for.
vi.mock('../components/LazyScore', async () => ({ LazyScore: (await import('../test/notation')).NotationLine }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

const item = (id: string, exerciseId: string): RoutineItem => ({ id, exerciseId, tempo: 60 })
/** The ids of the user's own exercises as they are in storage now. */
const ownIds = () => storedOwn().map((o) => o.exercise.id)

beforeEach(() => localStorage.clear())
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
    expect(ownIds()).toEqual(['own-2'])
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
    expect(ownIds()).toEqual(['own-1', 'own-2'])
    expect(stored()[0].items).toHaveLength(3)
  })

  it('lists the routines as they are while it asks: one that another tab lets use the exercise meanwhile would lose it unnamed', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-1')))
    open('/exercises/own-1')
    await tap('Delete')
    const question = await screen.findByRole('alertdialog')
    elsewhere(() => store(routine('r1', 'Warm-up', item('i1', 'own-1')), routine('r2', 'Grooves', item('i2', 'own-1'))), ROUTINES)
    expect(within(question).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['Warm-up', 'Grooves'])
    expect(question.textContent).toContain('also from the routines that use it:')
    await tap('Delete exercise')
    expect(stored()).toEqual([routine('r1', 'Warm-up'), routine('r2', 'Grooves')])
  })

  it('says so when the last routine lets go of the exercise in another tab while it asks', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-1')))
    open('/exercises/own-1')
    await tap('Delete')
    const question = await screen.findByRole('alertdialog')
    elsewhere(() => store(routine('r1', 'Warm-up')), ROUTINES)
    expect(document.getElementById(question.getAttribute('aria-describedby') ?? '')?.textContent).toBe('The exercise goes. No routine uses it any more.')
    await tap('Delete exercise')
    expect(ownIds()).toEqual(['own-2'])
    expect(stored()).toEqual([routine('r1', 'Warm-up')])
  })

  it('keeps its texts while the dialog closes, though the routines have lost the exercise by then', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-1')))
    open('/exercises/own-1')
    await tap('Delete')
    const question = await screen.findByRole('alertdialog')
    elsewhere(() => store(routine('r1', 'Warm-up', item('i1', 'own-1')), routine('r2', 'Grooves', item('i2', 'own-1'))), ROUTINES)
    const said = question.textContent
    expect(said).toContain('Grooves')
    // The dialog is on screen until its closing animation has ended, which here it never does.
    question.getAnimations = () => [{ finished: new Promise(() => {}) } as unknown as Animation]
    await tap('Delete exercise')
    expect(stored()).toEqual([routine('r1', 'Warm-up'), routine('r2', 'Grooves')])
    expect(question.isConnected).toBe(true)
    expect(question.textContent).toBe(said)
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
    expect(ownIds()).toEqual(['own-1', 'own-2'])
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
    expect(ownIds()).toEqual(['own-2'])
    expect(screen.queryByRole('button', { name: 'My fill' })).toBeNull()
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i2', 'shuffle'), item('i4', 'own-2')), routine('r2', 'Grooves', item('i5', 'own-2')), routine('r3', 'Only fills')])

    await tap('Routines', 'link')
    expect(screen.getByRole('link', { name: /^Warm-up\s*2 exercises$/ }).textContent).toContain('1. Shuffle[notation: Shuffle at 60]2. My groove[notation: My groove at 60]')
    expect(screen.getByRole('link', { name: /^Only fills\s*0 exercises$/ }).textContent).toContain('Empty routine')
  })

  it('writes the exercises before the routines', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-1')))
    open('/exercises/own-1')
    await tap('Delete')
    const written = vi.spyOn(Storage.prototype, 'setItem')
    await tap('Delete exercise')
    expect(written.mock.calls.map(([key]) => key)).toEqual([EXERCISES, ROUTINES])
  })
})

/** What another tab does: it changes the storage, and this tab hears of the keys named, in that order. */
const elsewhere = (change: () => void, ...keys: (string | null)[]) => {
  change()
  for (const key of keys) act(() => void window.dispatchEvent(new StorageEvent('storage', { key })))
}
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
    elsewhere(() => localStorage.removeItem(EXERCISES), EXERCISES)
    await tap('Delete routine')
    expect((await screen.findByRole('alertdialog', { name: 'Delete "Warm-up"?' })).textContent).toContain('The routine and its 2 exercises go.')
  })

  it('goes without a word: nothing is shown, logged or sent', () => {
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
    for (const call of [...logged, ...sent]) expect(call).not.toHaveBeenCalled()
  })

  it('is dropped as soon as its exercise goes from storage in another tab; the routine stays', () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')), routine('r2', 'Only fills', item('i3', 'own-1')))
    open('/routines')
    expect(tile(/^Warm-up\s*2 exercises$/)).toBeTruthy()
    elsewhere(() => localStorage.removeItem(EXERCISES), EXERCISES)
    expect(tile(/^Warm-up\s*1 exercise$/).textContent).toContain('1. Shuffle[notation: Shuffle at 60]')
    expect(tile(/^Only fills\s*0 exercises$/)).toBeTruthy()
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i2', 'shuffle')), routine('r2', 'Only fills')])
  })

  it('is not stored again by a Save from an edit state that began before its exercise went', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')))
    open('/routines/r1/edit')
    // Another tab deletes the exercise, and with it the item.
    elsewhere(
      () => {
        storeOwn()
        store(routine('r1', 'Warm-up', item('i2', 'shuffle')))
      },
      EXERCISES,
      ROUTINES,
    )
    await tap('Save')
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i2', 'shuffle'))])
    expect(screen.getByRole('article').textContent).toContain('1. Shuffle[notation: Shuffle at 60]')
  })
})

// Each store reads the storage as it is when a change reaches it, and hears only of its own key. A tab that
// was asleep works through the changes it missed one by one, so for a moment its two lists are of different
// ages. A drop decided between those two lists would take what is there, or write back what is old.
describe('a tab that is behind', () => {
  it('keeps an item whose routine reaches it before the exercise the item points at', () => {
    store(routine('r1', 'Warm-up'))
    open('/routines')
    // Another tab renames the routine, saves a new exercise, and then adds it to the routine. This tab
    // hears of the rename first, and by then the storage holds all three changes.
    elsewhere(() => {
      storeOwn(own('own-1', 'My fill'))
      store(routine('r1', 'Evening', item('i1', 'own-1')))
    }, ROUTINES)
    expect(stored()).toEqual([routine('r1', 'Evening', item('i1', 'own-1'))])
    expect(tile(/^Evening\s*1 exercise$/)).toBeTruthy()
    // The exercise follows, and the item is drawn.
    elsewhere(() => {}, EXERCISES)
    expect(tile(/^Evening\s*1 exercise$/).textContent).toContain('1. My fill[notation: My fill at 60]')
    expect(stored()).toEqual([routine('r1', 'Evening', item('i1', 'own-1'))])
    expect(ownIds()).toEqual(['own-1'])
  })

  it('drops from the routines as they are in storage, not as it last saw them', () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')))
    open('/routines')
    // Another tab deletes the exercise with its item, and then renames the routine. This tab hears of
    // the exercises first, while its own routines are still the old ones.
    elsewhere(() => {
      storeOwn()
      store(routine('r1', 'Evening', item('i2', 'shuffle')))
    }, EXERCISES)
    expect(stored()).toEqual([routine('r1', 'Evening', item('i2', 'shuffle'))])
    expect(tile(/^Evening\s*1 exercise$/)).toBeTruthy()
  })

  it('follows a storage that another tab cleared: it keeps neither the exercises nor the routines to write them back later', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')))
    open('/routines')
    elsewhere(() => localStorage.clear(), null)
    expect(screen.queryByRole('link', { name: /^Warm-up/ })).toBeNull()
    expect(stored()).toEqual([])
    expect(ownIds()).toEqual([])
    // A routine made now is the only one, and it is written with nothing that points at a lost exercise.
    await tap('New routine')
    await tap('Save')
    expect(stored()).toEqual([{ id: expect.any(String), name: 'New routine', items: [] }])
    expect(ownIds()).toEqual([])
    await tap('Exercises', 'link')
    expect(screen.queryByRole('button', { name: 'My fill' })).toBeNull()
  })
})
