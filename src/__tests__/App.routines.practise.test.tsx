import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Exercise } from '../exercise/model'
import { open, tap } from '../test/app'
import { engine, resetEngine } from '../test/metronomeEngine'
import { elsewhere, everythingStored, own, routine, store, stored, storeOwn } from '../test/routines'
import { pageScroller } from '../test/zoom'

// Practising a routine inside the app: its address, the history, the screen and the metronome.
// alphaTab does not run in jsdom, so the notation is a line that says what was asked for. The metronome is
// the app's own down to its engine, which makes no sound here and only says what it was told.
vi.mock('../components/LazyScore', () => ({
  LazyScore: ({ exercise }: { exercise: Exercise }) => <span>{`[notation: ${exercise.title} at ${exercise.tempo.start}]`}</span>,
}))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

vi.mock('../audio/metronome', async (original) => ({
  ...(await original<typeof import('../audio/metronome')>()),
  Metronome: (await import('../test/metronomeEngine')).SilentEngine,
}))

const METRONOME = 'stick-figures.metronome'

/** Three items: the paradiddle twice, at its own tempo each time, around a built-in exercise in 6/8. */
const warmUp = () =>
  routine(
    'r1',
    'Warm-up',
    { id: 'i1', exerciseId: 'paradiddle', tempo: 66, note: 'Slow and even.' },
    { id: 'i2', exerciseId: 'six-eight', tempo: 72 },
    { id: 'i3', exerciseId: 'paradiddle', tempo: 104 },
  )

beforeEach(() => {
  localStorage.clear()
  resetEngine()
})

afterEach(() => vi.restoreAllMocks())

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
/** The paper with the exercise being practised. */
const paper = () => screen.getByRole('article')
/** The top bar's line: the routine's name and where practice is in it. */
const place = () => screen.getByRole('heading', { level: 1 }).textContent

describe('the read view', () => {
  it('has a Practise button that starts practising at the first item', async () => {
    store(warmUp())
    const { path } = open('/routines/r1')
    await tap('Practise')
    expect(path()).toBe('/routines/r1/practise')
    // One level below the screen's heading, the routine's name; on the routine sheet it is a level lower.
    expect(within(paper()).getByRole('heading', { level: 2, name: '1. Single paradiddle' })).toBeTruthy()
  })

  it('cannot start practising an empty routine', () => {
    store(routine('r1', 'Warm-up'))
    open('/routines/r1')
    expect(button('Practise').disabled).toBe(true)
  })

  it('E2: cannot start practising a routine whose exercises are all gone', () => {
    store(routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'own-gone', tempo: 80 }))
    open('/routines/r1')
    expect(button('Practise').disabled).toBe(true)
  })
})

describe('the practise address', () => {
  it('shows the read view for a routine with nothing to practise, with the tabs', () => {
    store(routine('r1', 'Warm-up'))
    const { path } = open('/routines/r1/practise')
    expect(path()).toBe('/routines/r1')
    expect(within(screen.getByRole('article')).getByText('Empty routine')).toBeTruthy()
    expect(screen.getByRole('navigation')).toBeTruthy()
  })

  it('is no address for a routine that is not stored, and leads to the catalog', () => {
    store(warmUp())
    const { path } = open('/routines/nowhere/practise')
    expect(path()).toBe('/routines')
  })

  it('takes the whole screen: the tabs and the legal footer are not shown', () => {
    store(warmUp())
    open('/routines/r1/practise')
    expect(within(paper()).getByRole('heading', { name: '1. Single paradiddle' })).toBeTruthy()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Routines' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Impressum' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Analytics consent' })).toBeNull()
  })

  it('asks about analytics again once practice is left: the question was only out of sight', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Stop practising')
    expect(screen.getByRole('region', { name: 'Analytics consent' })).toBeTruthy()
  })
})

describe('the practise screen', () => {
  it("has a top bar with Stop practising and the routine's name with the place in it", () => {
    store(warmUp())
    open('/routines/r1/practise')
    expect(button('Stop practising')).toBeTruthy()
    expect(place()).toMatch(/^Warm-up\s*1 of 3$/)
  })

  it('shows one exercise on paper: its number and name, its note, then its notation at the item tempo', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    expect(paper().textContent).toBe('1. Single paradiddleSlow and even.[notation: Single paradiddle at 66]')
    await tap('Next')
    expect(paper().textContent).toBe('2. 6/8 groove[notation: 6/8 groove at 72]')
    await tap('Next')
    expect(paper().textContent).toBe('3. Single paradiddle[notation: Single paradiddle at 104]')
  })

  it('shows each exercise from its top, also after a long one was scrolled', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    pageScroller().scrollTop = 400
    pageScroller().scrollLeft = 30
    await tap('Next')
    expect(pageScroller().scrollTop).toBe(0)
    expect(pageScroller().scrollLeft).toBe(0)
  })

  it('E2: leaves out an item whose exercise is gone, and counts the others', async () => {
    storeOwn(own('own-1', 'My fill'))
    store(routine('r1', 'Fills', { id: 'i1', exerciseId: 'own-gone', tempo: 60 }, { id: 'i2', exerciseId: 'own-1', tempo: 92 }, { id: 'i3', exerciseId: 'shuffle', tempo: 70 }))
    open('/routines/r1/practise')
    expect(place()).toMatch(/^Fills\s*1 of 2$/)
    expect(paper().textContent).toBe('1. My fill[notation: My fill at 92]')
    await tap('Next')
    expect(paper().textContent).toBe('2. Shuffle[notation: Shuffle at 70]')
    expect(button('Finish')).toBeTruthy()
  })
})

describe('moving through a routine', () => {
  it('goes by hand with Previous and Next; Previous is disabled on the first item and Next reads Finish on the last', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    expect(button('Previous exercise').disabled).toBe(true)
    await tap('Next')
    expect(place()).toMatch(/2 of 3$/)
    expect(button('Previous exercise').disabled).toBe(false)
    await tap('Next')
    expect(place()).toMatch(/3 of 3$/)
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    expect(button('Finish')).toBeTruthy()
    await tap('Previous exercise')
    expect(place()).toMatch(/2 of 3$/)
    expect(button('Next')).toBeTruthy()
    await tap('Previous exercise')
    expect(place()).toMatch(/1 of 3$/)
    expect(button('Previous exercise').disabled).toBe(true)
  })
})

/** The tempo as the metronome under the paper shows it. */
const metronome = () => within(screen.getByRole('group', { name: 'Metronome' })).getByRole('status').textContent

describe('the metronome while practising', () => {
  it("is pointed at the first item on entering, at its item tempo and its exercise's beats per bar, and does not start", async () => {
    store(warmUp())
    open('/routines/r1')
    await tap('Practise')
    expect(engine.settings).toMatchObject({ bpm: 66, beats: 4 })
    expect(engine.running).toBe(false)
    expect(metronome()).toBe('66BPM')
    expect(button('Click')).toBeTruthy()
  })

  it('is pointed at the new item by every move', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Next')
    expect(engine.settings).toMatchObject({ bpm: 72, beats: 6, accents: [2, 1, 1, 1, 1, 1] })
    expect(metronome()).toBe('72BPM')
    await tap('Next')
    expect(engine.settings).toMatchObject({ bpm: 104, beats: 4, accents: [2, 1, 1, 1] })
    await tap('Previous exercise')
    expect(engine.settings).toMatchObject({ bpm: 72, beats: 6 })
    expect(engine.running).toBe(false)
  })

  it('starts with Click and stops with Stop', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Click')
    expect(engine.running).toBe(true)
    await tap('Stop')
    expect(engine.running).toBe(false)
    expect(button('Click')).toBeTruthy()
  })

  it("carries on through a move when it is running, at the new item's tempo", async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Click')
    await tap('Next')
    expect(engine.running).toBe(true)
    expect(engine.settings).toMatchObject({ bpm: 72, beats: 6 })
    expect(button('Stop')).toBeTruthy()
  })
})

describe('leaving practice', () => {
  /** From the catalog into the routine and on into practice, with the click running on the second item. */
  async function practising() {
    store(warmUp())
    const page = open('/routines')
    await tap(/Warm-up/, 'link')
    await tap('Practise')
    await tap('Next')
    await tap('Click')
    expect(engine.running).toBe(true)
    return page
  }

  /** The read view is shown, with the tabs, and the click has stopped. */
  function expectReadView(path: () => string) {
    expect(path()).toBe('/routines/r1')
    expect(screen.getByRole('button', { name: 'Practise' })).toBeTruthy()
    expect(screen.getByRole('navigation')).toBeTruthy()
    expect(engine.running).toBe(false)
  }

  it('Stop practising stops the click and returns to the read view in one step', async () => {
    const { path, back } = await practising()
    await tap('Stop practising')
    expectReadView(path)
    // Practice has left nothing in the history: back from the read view is the catalog, as before it.
    await back()
    expect(path()).toBe('/routines')
  })

  it('Finish on the last item stops the click and returns to the read view in one step', async () => {
    const { path, back } = await practising()
    await tap('Next')
    await tap('Finish')
    expectReadView(path)
    await back()
    expect(path()).toBe('/routines')
  })

  it("the browser's back button stops the click and returns to the read view in one step: moves added nothing to the history", async () => {
    const { path, back } = await practising()
    await tap('Next')
    await tap('Previous exercise')
    await back()
    expectReadView(path)
    await back()
    expect(path()).toBe('/routines')
  })

  it('returns to the read view also when practice was opened by its address', async () => {
    store(warmUp())
    const { path } = open('/routines/r1/practise')
    await tap('Click')
    await tap('Stop practising')
    expectReadView(path)
  })

  it('does not go back into practice with the back button after Stop practising', async () => {
    store(warmUp())
    const { path, back } = open('/routines/r1/practise')
    await tap('Stop practising')
    await back()
    expect(path()).toBe('/routines/r1')
  })
})

// Rule E12: a practice works from the routine and its exercises as they were when it started. What another
// tab stores meanwhile, and later a sync run, shows when practice is left.
describe('a change that arrives while a routine is practised', () => {
  /** A routine of the user's own fill and a built-in exercise, practised from its read view. */
  async function practisingFills() {
    storeOwn(own('own-1', 'My fill', 92))
    store(routine('r1', 'Fills', { id: 'i1', exerciseId: 'own-1', tempo: 92 }, { id: 'i2', exerciseId: 'shuffle', tempo: 70 }))
    const page = open('/routines/r1')
    await tap('Practise')
    return page
  }
  /** The rows of the routine sheet in the read view. */
  const sheetRows = () => within(screen.getByRole('article')).getAllByRole('listitem').map((row) => row.textContent)

  it('E12: an edit of the routine neither moves nor ends the practice, and shows when practice is left', async () => {
    store(warmUp())
    const { path } = open('/routines/r1')
    await tap('Practise')
    await tap('Next')
    await tap('5 BPM faster')
    await tap('Click')
    // Another tab renames the routine and takes its first two items out.
    await elsewhere(() => store(routine('r1', 'Evening', { id: 'i3', exerciseId: 'paradiddle', tempo: 120 })))
    expect(place()).toMatch(/^Warm-up\s*2 of 3$/)
    expect(paper().textContent).toBe('2. 6/8 groove[notation: 6/8 groove at 77]')
    expect(engine.running).toBe(true)
    expect(engine.settings).toMatchObject({ bpm: 77, beats: 6 })
    // The practice goes on through the routine as it was, at the tempos it had.
    await tap('Next')
    expect(paper().textContent).toBe('3. Single paradiddle[notation: Single paradiddle at 104]')
    await tap('Previous exercise')
    await tap('Previous exercise')
    expect(paper().textContent).toBe('1. Single paradiddleSlow and even.[notation: Single paradiddle at 66]')
    await tap('Stop practising')
    expect(path()).toBe('/routines/r1')
    expect(screen.getByRole('heading', { name: 'Evening' })).toBeTruthy()
    expect(sheetRows()).toEqual(['1. Single paradiddle[notation: Single paradiddle at 120]'])
    // The next practice is of the routine as it is now.
    await tap('Practise')
    expect(place()).toMatch(/^Evening\s*1 of 1$/)
  })

  it('E12: an edit of an exercise in it does not change what is practised, and shows when practice is left', async () => {
    const { path } = await practisingFills()
    await elsewhere(() => storeOwn(own('own-1', 'My fill, with flams', 100)))
    expect(place()).toMatch(/^Fills\s*1 of 2$/)
    expect(paper().textContent).toBe('1. My fill[notation: My fill at 92]')
    await tap('Next')
    await tap('Previous exercise')
    expect(paper().textContent).toBe('1. My fill[notation: My fill at 92]')
    await tap('Stop practising')
    expect(path()).toBe('/routines/r1')
    expect(sheetRows()[0]).toBe('1. My fill, with flams[notation: My fill, with flams at 92]')
  })

  it('E12: a delete of an exercise in it neither moves nor ends the practice: the item is hidden when practice is left', async () => {
    const { path } = await practisingFills()
    await tap('Click')
    await elsewhere(() => storeOwn())
    expect(place()).toMatch(/^Fills\s*1 of 2$/)
    expect(paper().textContent).toBe('1. My fill[notation: My fill at 92]')
    expect(engine.running).toBe(true)
    await tap('Next')
    expect(place()).toMatch(/2 of 2$/)
    await tap('Previous exercise')
    expect(paper().textContent).toBe('1. My fill[notation: My fill at 92]')
    await tap('Stop practising')
    expect(path()).toBe('/routines/r1')
    expect(sheetRows()).toEqual(['1. Shuffle[notation: Shuffle at 70]'])
  })

  it('E12: a delete of every exercise in it does not end the practice either, though the routine could not be practised any more', async () => {
    storeOwn(own('own-1', 'My fill', 92))
    store(routine('r1', 'Fills', { id: 'i1', exerciseId: 'own-1', tempo: 92 }))
    const { path } = open('/routines/r1/practise')
    await elsewhere(() => storeOwn())
    expect(path()).toBe('/routines/r1/practise')
    expect(paper().textContent).toBe('1. My fill[notation: My fill at 92]')
    expect(screen.queryByRole('navigation')).toBeNull()
    await tap('Finish')
    expect(path()).toBe('/routines/r1')
    expect(button('Practise').disabled).toBe(true)
  })

  it('E12: a delete of the routine does not end the practice, which still takes the whole screen; leaving it leads to the catalog', async () => {
    store(warmUp())
    const { path } = open('/routines/r1')
    await tap('Practise')
    await tap('Next')
    await tap('Click')
    await elsewhere(() => store())
    expect(path()).toBe('/routines/r1/practise')
    expect(place()).toMatch(/^Warm-up\s*2 of 3$/)
    expect(paper().textContent).toBe('2. 6/8 groove[notation: 6/8 groove at 72]')
    expect(engine.running).toBe(true)
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Impressum' })).toBeNull()
    await tap('Next')
    expect(place()).toMatch(/3 of 3$/)
    await tap('Finish')
    expect(path()).toBe('/routines')
    expect(screen.getByRole('navigation')).toBeTruthy()
    expect(engine.running).toBe(false)
    expect(stored()).toEqual([])
  })

  it('E12: a practice opened by its address is left for the catalog too when its routine was deleted meanwhile', async () => {
    store(warmUp())
    const { path } = open('/routines/r1/practise')
    await elsewhere(() => store())
    expect(place()).toMatch(/^Warm-up\s*1 of 3$/)
    await tap('Stop practising')
    expect(path()).toBe('/routines')
  })

  it('E12: another routine that is practised next is taken as it is then', async () => {
    store(warmUp(), routine('r2', 'Grooves', { id: 'i9', exerciseId: 'shuffle', tempo: 70 }))
    const { path } = open('/routines/r1/practise')
    await elsewhere(() => store(warmUp(), routine('r2', 'Grooves, slow', { id: 'i9', exerciseId: 'shuffle', tempo: 50 })))
    await tap('Stop practising')
    await tap('Back to Routines', 'link')
    await tap(/^Grooves, slow/, 'link')
    await tap('Practise')
    expect(path()).toBe('/routines/r2/practise')
    expect(place()).toMatch(/^Grooves, slow\s*1 of 1$/)
    expect(paper().textContent).toBe('1. Shuffle[notation: Shuffle at 50]')
  })
})

describe('what a practice leaves behind', () => {
  it('is nothing: a reload starts again at the first item with the metronome stopped', async () => {
    store(warmUp())
    const { reload, path } = open('/routines/r1/practise')
    const before = everythingStored()
    await tap('Next')
    await tap('Click')
    expect(everythingStored()).toEqual(before)
    await reload()
    expect(path()).toBe('/routines/r1/practise')
    expect(place()).toMatch(/1 of 3$/)
    expect(button('Click')).toBeTruthy()
    expect(engine.running).toBe(false)
    expect(engine.settings).toMatchObject({ bpm: 66, beats: 4 })
    expect(everythingStored()).toEqual(before)
  })

  it("leaves the Metronome tab as the user had it: the item's tempo and beats were only borrowed", async () => {
    const mine = { bpm: 132, beats: 3, subdivision: 2, accents: [2, 0, 1], volume: 0.5, subdivisionVolume: 0.5 }
    localStorage.setItem(METRONOME, JSON.stringify(mine))
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Next')
    expect(engine.settings).toMatchObject({ bpm: 72, beats: 6, subdivision: 2, accents: [2, 0, 1, 1, 1, 1] })
    expect(JSON.parse(localStorage.getItem(METRONOME)!)).toEqual(mine)
    await tap('Stop practising')
    expect(engine.settings).toEqual(mine)
    expect(JSON.parse(localStorage.getItem(METRONOME)!)).toEqual(mine)
    await tap('Metronome', 'link')
    expect(screen.getByText('132')).toBeTruthy()
  })
})
