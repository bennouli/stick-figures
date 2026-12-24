import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoutineItem } from '../routines/model'
import { aMoment, notices, open, sheetRows, tap } from '../test/app'
import { elsewhere, everythingStored, own, routine, store, stored, storedOwn, storeOwn, unheard, whenStored } from '../test/routines'
import { shownAgain, startAgain, storeAsItIs } from '../test/tabs'

// What happens to routines when an exercise they use goes: deleted by the user, or missing from the store.
// Its items are hidden wherever the routine is shown, and stay in the stored routine (rules E2 to E5).
// alphaTab does not run in jsdom, so the notation is a line that says which exercise was asked for.
vi.mock('../components/LazyScore', async () => ({ LazyScore: (await import('../test/notation')).NotationLine }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

const item = (id: string, exerciseId: string): RoutineItem => ({ id, exerciseId, tempo: 60 })
/** The ids of the user's own exercises as they are stored now. */
const ownIds = () => storedOwn().map((o) => o.exercise.id)
/** The records of the routines as the store holds them, with the time each was last written. */
const routineRecords = () => everythingStored().records.filter((record) => record.kind === 'routine')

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

  it('lists the routines as they are while it asks: one that another tab lets use the exercise meanwhile is named too', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-1')))
    open('/exercises/own-1')
    await tap('Delete')
    const question = await screen.findByRole('alertdialog')
    await elsewhere(() => store(routine('r1', 'Warm-up', item('i1', 'own-1')), routine('r2', 'Grooves', item('i2', 'own-1'))))
    expect(within(question).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['Warm-up', 'Grooves'])
    expect(question.textContent).toContain('also from the routines that use it:')
    await tap('Delete exercise')
    expect(ownIds()).toEqual(['own-2'])
    // Its items are hidden, and stay in the stored routines (rule E3).
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i1', 'own-1')), routine('r2', 'Grooves', item('i2', 'own-1'))])
  })

  it('says so when the last routine lets go of the exercise in another tab while it asks', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-1')))
    open('/exercises/own-1')
    await tap('Delete')
    const question = await screen.findByRole('alertdialog')
    await elsewhere(() => store(routine('r1', 'Warm-up')))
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
    await elsewhere(() => store(routine('r1', 'Warm-up', item('i1', 'own-1')), routine('r2', 'Grooves', item('i2', 'own-1'))))
    const said = question.textContent
    expect(said).toContain('Grooves')
    // The dialog is on screen until its closing animation has ended, which here it never does.
    question.getAnimations = () => [{ finished: new Promise(() => {}) } as unknown as Animation]
    await tap('Delete exercise')
    expect(ownIds()).toEqual(['own-2'])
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

  it('E3: that is swapped, with a version set aside that this version of the app cannot read, asks like any other', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-1')))
    await whenStored()
    await storeAsItIs({ kind: 'exercise', id: 'own-1', arrival: 1, state: 'swapped', account: { version: 3, doc: own('own-1', 'My fill'), savedAt: 1 }, swap: { doc: { newer: true }, savedAt: 2 } })
    await startAgain()
    open('/exercises/own-1')
    await tap('Delete')
    const question = await screen.findByRole('alertdialog', { name: 'Delete "My fill"?' })
    expect(within(question).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['Warm-up'])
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

  // Before rule E3 confirming also took the exercise's items out of every stored routine.
  it('E3: confirming deletes only the exercise: no stored routine is written, and its items are hidden wherever the routines are shown', async () => {
    const routines = [
      routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle'), item('i3', 'own-1'), item('i4', 'own-2')),
      routine('r2', 'Grooves', item('i5', 'own-2')),
      routine('r3', 'Only fills', item('i6', 'own-1'), item('i7', 'own-1')),
    ]
    store(...routines)
    const before = routineRecords()
    open('/exercises/own-1')
    await tap('Delete')
    await tap('Delete exercise')
    expect(warning()).toBeNull()
    expect(ownIds()).toEqual(['own-2'])
    expect(screen.queryByRole('button', { name: 'My fill' })).toBeNull()
    expect(stored()).toEqual(routines)
    await whenStored()
    expect(routineRecords()).toEqual(before)

    await tap('Routines', 'link')
    expect(screen.getByRole('link', { name: /^Warm-up\s*2 exercises$/ }).textContent).toContain('1. Shuffle[notation: Shuffle at 60]2. My groove[notation: My groove at 60]')
    expect(screen.getByRole('link', { name: /^Only fills\s*0 exercises$/ }).textContent).toContain('Empty routine')
  })

  // Before the device store this pinned that the exercises were written to localStorage before the
  // routines, and then that the delete and the drop of its items were both stored. Rule E3 leaves one
  // change to store: the exercise's.
  it('D3: is stored: the exercise is not back after a reload, and the routines are as they were', async () => {
    const routines = [routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle'))]
    store(...routines)
    const { reload } = open('/exercises/own-1')
    await tap('Delete')
    await tap('Delete exercise')
    expect(ownIds()).toEqual(['own-2'])
    await reload()
    expect(ownIds()).toEqual(['own-2'])
    expect(stored()).toEqual(routines)
  })

  // Before rule E3 this pinned that the items were taken out of the routines as IndexedDB held them (rule
  // D11). Nothing is taken out of a routine any more, so what another tab stored meanwhile stays whole.
  it('E3: leaves a routine that another tab has changed meanwhile as that tab stored it', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')))
    open('/exercises/own-1')
    // Another tab renames the routine and adds the exercise once more, and this tab has not heard of it.
    const elsewhereStored = routine('r1', 'Evening', item('i1', 'own-1'), item('i2', 'shuffle'), item('i3', 'own-1'))
    await unheard(() => store(elsewhereStored))
    await tap('Delete')
    await tap('Delete exercise')
    await whenStored()
    expect(ownIds()).toEqual(['own-2'])
    expect(stored()).toEqual([elsewhereStored])
  })
})

const tile = (name: RegExp) => screen.getByRole('link', { name })

describe('an item whose exercise cannot be found', () => {
  // Before rule E2 such an item was dropped from its stored routine when the app started.
  it("E2: is hidden on the routine's tile and not counted there, and stays in the stored routine", async () => {
    const routines = [routine('r1', 'Warm-up', item('i1', 'gone'), item('i2', 'shuffle'), item('i3', 'gone')), routine('r2', 'Grooves', item('i4', 'paradiddle'))]
    store(...routines)
    const before = routineRecords()
    open('/routines')
    expect(tile(/^Warm-up\s*1 exercise$/).textContent).toContain('1. Shuffle[notation: Shuffle at 60]')
    expect(tile(/^Grooves\s*1 exercise$/)).toBeTruthy()
    await whenStored()
    expect(stored()).toEqual(routines)
    expect(routineRecords()).toEqual(before)
  })

  it('E2: a routine whose items are all hidden is shown as an empty one, and stays stored with them', async () => {
    store(routine('r1', 'Warm-up', item('i1', 'gone')))
    open('/routines')
    expect(tile(/^Warm-up\s*0 exercises$/).textContent).toContain('Empty routine')
    await whenStored()
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i1', 'gone'))])
  })

  it('E2: is not counted by what Delete routine says', async () => {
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

  it('E2: is hidden without a word: nothing is shown, logged, sent or written', async () => {
    const logged = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => vi.spyOn(console, level))
    // The two ways a page sends something by itself. jsdom has no sendBeacon of its own.
    const sent = [vi.fn(), vi.fn()]
    vi.stubGlobal('fetch', sent[0])
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { sendBeacon: sent[1] }))
    store(routine('r1', 'Warm-up', item('i1', 'gone'), item('i2', 'shuffle')))
    const before = routineRecords()
    open('/routines/r1')
    expect(screen.getByRole('article').textContent).toContain('1. Shuffle[notation: Shuffle at 60]')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    // Nor does a notice follow later.
    await whenStored()
    await aMoment()
    expect(notices()).toEqual([])
    expect(routineRecords()).toEqual(before)
    for (const call of [...logged, ...sent]) expect(call).not.toHaveBeenCalled()
  })

  // Before rule E2 the item was dropped from the stored routine as soon as its exercise went.
  it('E2: is hidden as soon as its exercise goes from the store in another tab; the stored routines do not change', async () => {
    storeOwn(own('own-1', 'My fill'))
    const routines = [routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')), routine('r2', 'Only fills', item('i3', 'own-1'))]
    store(...routines)
    open('/routines')
    expect(tile(/^Warm-up\s*2 exercises$/)).toBeTruthy()
    await elsewhere(() => storeOwn())
    expect(tile(/^Warm-up\s*1 exercise$/).textContent).toContain('1. Shuffle[notation: Shuffle at 60]')
    expect(tile(/^Only fills\s*0 exercises$/).textContent).toContain('Empty routine')
    await whenStored()
    expect(stored()).toEqual(routines)
  })

  // Before rule Y17 this pinned that any Save from an edit state stored the routine without the item. A
  // Save without a change stores nothing now, so it drops nothing; a Save of a change is the test below.
  it('Y17: is not dropped by a Save from an edit state without a change: nothing is stored, and the item is back when its exercise is', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')))
    open('/routines/r1/edit')
    // Another tab deletes the exercise. The routine is not touched by that: it still has the item.
    await elsewhere(() => storeOwn())
    const before = routineRecords()
    await tap('Save')
    // The record is the one it was, with the time it was last written, and the routine still holds the item.
    expect(routineRecords()).toEqual(before)
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle'))])
    // Save leaves edit state for the read view all the same, where the item is hidden.
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 60]'])
    await elsewhere(() => storeOwn(own('own-1', 'My fill')))
    expect(sheetRows()).toEqual(['1. My fill[notation: My fill at 60]', '2. Shuffle[notation: Shuffle at 60]'])
  })

  it('E4: is not stored again by a Save of a change from an edit state: the routine is stored with the items whose exercise is there at that moment', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')))
    open('/routines/r1/edit')
    // Another tab deletes the exercise. The routine is not touched by that: it still has the item.
    await elsewhere(() => storeOwn())
    expect(stored()).toEqual([routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle'))])
    await userEvent.type(screen.getByRole('textbox', { name: 'Routine name' }), ', renamed')
    await tap('Save')
    expect(stored()).toEqual([routine('r1', 'Warm-up, renamed', item('i2', 'shuffle'))])
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 60]'])
    // What a Save stored without the item stays without it.
    await elsewhere(() => storeOwn(own('own-1', 'My fill')))
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 60]'])
  })

  it('E5: is shown again when its exercise comes back, in every routine that was not saved with a change since', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')), routine('r2', 'Fills', item('i3', 'own-1'), item('i4', 'shuffle')))
    open('/routines')
    await elsewhere(() => storeOwn())
    expect(tile(/^Warm-up\s*1 exercise$/)).toBeTruthy()
    // The second routine is saved from its edit state, with a change, while the exercise is away.
    await tap(/^Fills/, 'link')
    await tap('Edit')
    await userEvent.type(await screen.findByRole('textbox', { name: 'Routine name' }), ', renamed')
    await tap('Save')
    await tap('Back to Routines', 'link')
    // The exercise comes back under its id, as it will when a sync run brings the account's version.
    await elsewhere(() => storeOwn(own('own-1', 'My fill')))
    expect(tile(/^Warm-up\s*2 exercises$/).textContent).toContain('1. My fill[notation: My fill at 60]2. Shuffle[notation: Shuffle at 60]')
    expect(tile(/^Fills, renamed\s*1 exercise$/).textContent).toContain('1. Shuffle[notation: Shuffle at 60]')
  })
})

// Before the device store each of the two lists was read from localStorage when a `storage` event for its
// key arrived, so a tab that had been asleep had two lists of different ages for a moment, and these tests
// pinned what it did then. The device store reads everything in one go, and a tab that is behind makes its
// changes to the records as IndexedDB holds them (rule D11). That is what they pin now.
describe('a tab that is behind', () => {
  // Before rule E2 the tab caught up by itself: it wrote the routine back without the item, and that write
  // read what IndexedDB held. Now it writes nothing, and catches up when it is shown again.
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
    await shownAgain()
    expect(stored()).toEqual([routine('r1', 'Evening', item('i1', 'own-1'))])
    expect(tile(/^Evening\s*1 exercise$/).textContent).toContain('1. My fill[notation: My fill at 60]')
    expect(ownIds()).toEqual(['own-1'])
  })

  it('D11: reads the store when it is shown again after it was asleep, and hides what is missing from the routines as IndexedDB holds them', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Warm-up', item('i1', 'own-1'), item('i2', 'shuffle')))
    open('/routines')
    // While this tab is asleep another one deletes the exercise and renames the routine.
    const elsewhereStored = routine('r1', 'Evening', item('i1', 'own-1'), item('i2', 'shuffle'))
    await unheard(() => {
      storeOwn()
      store(elsewhereStored)
    })
    expect(tile(/^Warm-up\s*2 exercises$/)).toBeTruthy()
    await shownAgain()
    expect(tile(/^Evening\s*1 exercise$/).textContent).toContain('1. Shuffle[notation: Shuffle at 60]')
    await whenStored()
    expect(stored()).toEqual([elsewhereStored])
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
    expect(ownIds()).toEqual([])
    // A routine made now is the only one, and it is written with nothing that points at a lost exercise.
    await tap('New routine')
    await tap('Save')
    expect(stored()).toEqual([{ id: expect.any(String), name: 'New routine', items: [] }])
    expect(ownIds()).toEqual([])
    await tap('Exercises', 'link')
    expect(screen.queryByRole('button', { name: 'My fill' })).toBeNull()
    await reload()
    expect(stored()).toHaveLength(1)
    expect(ownIds()).toEqual([])
  })
})
