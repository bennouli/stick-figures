import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Exercise } from '../exercise/model'
import { open, tap } from '../test/app'
import { resizeTo, watchSizes } from '../test/room'
import { routine, store } from '../test/routines'
import { pageBox } from '../test/zoom'

// The room notation is given on the papers of the Routines tab, inside the app. alphaTab does not run in
// jsdom: the notation is a line that says which least width its score was handed, and the least width of
// a notation is what the test says it is.
const widths = vi.hoisted(() => ({
  /** The least width of each exercise's notation at a scale of 1, by exercise id. `undefined`: not measured yet. */
  at1: {} as Record<string, number | undefined>,
}))
vi.mock('../components/leastWidths', () => ({
  useLeastWidth: (exercises: Exercise[], scale: number) => {
    if (exercises.length === 0) return null
    const each = exercises.map((exercise) => widths.at1[exercise.id])
    return each.includes(undefined) ? undefined : Math.max(...(each as number[])) * scale
  },
}))
vi.mock('../components/LazyScore', () => ({
  LazyScore: ({ exercise, scale, leastWidth, paintInView }: { exercise: Exercise; scale?: number; leastWidth?: number | null; paintInView?: boolean }) => (
    <span data-score data-painted={paintInView ? 'in view' : 'at once'}>{`[${exercise.title}: scale ${scale ?? 'default'}, least width ${leastWidth ?? 'none'}]`}</span>
  ),
}))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))
vi.mock('../audio/metronome', async (original) => ({
  ...(await original<typeof import('../audio/metronome')>()),
  Metronome: (await import('../test/metronomeEngine')).SilentEngine,
}))

beforeEach(() => {
  localStorage.clear()
  // At a scale of 1: the paradiddle fits the sheet's 760 px at the sheet's scale, the drag does not.
  widths.at1 = { paradiddle: 400, 'rock-8ths': 300, 'drag-buzz': 900 }
  watchSizes()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const narrow = () => routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }, { id: 'i2', exerciseId: 'rock-8ths', tempo: 80 })
const wide = () => routine('r2', 'Rudiments', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }, { id: 'i2', exerciseId: 'drag-buzz', tempo: 60 })

/** The scores inside `within`, as what each was asked to draw. */
const scores = (inside: HTMLElement) => [...inside.querySelectorAll('[data-score]')].map((score) => score.textContent)
/** The routine sheet, also while a dialog over it hides it from the accessibility tree. */
const sheet = () => document.querySelector<HTMLElement>('article')!

describe.each([
  ['the read view', '/routines/r2'],
  ['edit state', '/routines/r2/edit'],
])('the routine sheet in %s', (_, url) => {
  it('hands every score the least width of the widest notation on the sheet, at the scale of the sheet', () => {
    store(wide())
    open(url)
    // 900 px at a scale of 1 are 1080 at the sheet's 1.2.
    expect(scores(sheet())).toEqual(['[Single paradiddle: scale 1.2, least width 1080]', '[Single drag tap & buzz: scale 1.2, least width 1080]'])
  })

  it('is as wide as its widest notation needs with what stands beside it, and at least one A4 page high at that width', () => {
    store(wide())
    open(url)
    // 1080 px of notation, 8 px of the score's frame and 40 px of the sheet on each side.
    expect(sheet().style.width).toBe('1176px')
    expect(parseFloat(sheet().style.minHeight)).toBeCloseTo((1176 * 297) / 210, 1)
  })

  it('is 760 px wide where no notation needs more', () => {
    store(narrow())
    open(url.replace('r2', 'r1'))
    expect(scores(sheet())).toEqual(['[Single paradiddle: scale 1.2, least width 480]', '[Rock beat – eighths: scale 1.2, least width 480]'])
    expect(sheet().style.width).toBe('760px')
    expect(parseFloat(sheet().style.minHeight)).toBeCloseTo((760 * 297) / 210, 1)
  })

  it('asks for no notation before every least width on it is known, and does not show what it has until then', () => {
    widths.at1['drag-buzz'] = undefined
    store(wide())
    open(url)
    expect(scores(sheet())).toEqual([])
    expect(within(sheet()).getByRole('heading', { name: 'Rudiments' }).closest('.invisible')).not.toBeNull()
  })

  it('Fit to screen fits one A4 page of the sheet at its real width', () => {
    store(wide())
    // A page of 1176 × 1663.2 px in a room 600 px high: 600 / 1663.2 = 0.3607.
    resizeTo(1132, 600)
    open(url)
    expect(screen.getByRole('button', { name: /^Zoom \d+ %, change$/ }).textContent?.replace(/\s/g, ' ')).toBe('36 %')
    // And where the width decides: 588 / 1176 = 0.5.
    resizeTo(588, 2000)
    expect(screen.getByRole('button', { name: /^Zoom \d+ %, change$/ }).textContent?.replace(/\s/g, ' ')).toBe('50 %')
    // The sheet is then as wide as the room.
    expect(pageBox().style.width).toBe('588px')
  })
})

describe('the routine sheet in edit state, when an exercise is added whose notation is not measured yet', () => {
  it('keeps what is drawn as it is, and asks for the new notation only once every least width is known', async () => {
    store(narrow())
    open('/routines/r1/edit')
    expect(sheet().style.width).toBe('760px')
    widths.at1['drag-buzz'] = undefined
    await tap('Add exercises')
    await tap(/^Single drag tap & buzz/)
    // Two scores as before, with the least width they were drawn with; the third is not asked for yet.
    expect(scores(sheet())).toEqual(['[Single paradiddle: scale 1.2, least width 480]', '[Rock beat – eighths: scale 1.2, least width 480]'])
    expect(sheet().querySelectorAll('ol > li')).toHaveLength(3)
    expect(sheet().style.width).toBe('760px')
    expect(sheet().querySelector('.invisible')).toBeNull()

    // Measured: now all three are as wide as the new one needs, and so is the sheet.
    widths.at1['drag-buzz'] = 900
    await tap('Done')
    // The stand-in for the measuring tells nobody: the sheet learns of it when it is next drawn.
    await tap('Hide list')
    expect(scores(sheet())).toEqual([
      '[Single paradiddle: scale 1.2, least width 1080]',
      '[Rock beat – eighths: scale 1.2, least width 1080]',
      '[Single drag tap & buzz: scale 1.2, least width 1080]',
    ])
    expect(sheet().style.width).toBe('1176px')
  })
})

describe('the thumbnail of a routine in the catalog', () => {
  const tile = () => screen.getByRole('link', { name: /^Rudiments/ })

  it('hands every score the least width of the widest notation on the sheet', () => {
    store(wide())
    open('/routines')
    expect(scores(tile())).toEqual(['[Single paradiddle: scale 1.2, least width 1080]', '[Single drag tap & buzz: scale 1.2, least width 1080]'])
  })

  it('shows the sheet at its real width, shrunk to the tile', () => {
    store(wide())
    open('/routines')
    const drawn = tile().querySelector('article')!.parentElement!
    expect(drawn.style.width).toBe('1176px')
    // The tile's page is 200 px wide.
    expect(parseFloat(drawn.style.transform.replace('scale(', ''))).toBeCloseTo(200 / 1176, 5)
  })
})

describe('the exercises beside the sheet in edit state', () => {
  // Pictures to know an exercise by: drawn in a fixed width, so a wide exercise is not shrunk to nothing.
  it('draw each score in the thumbnail\'s own width, with no least width, in the list and in the picker', async () => {
    store(wide())
    open('/routines/r2/edit')
    const list = screen.getByRole('list', { name: 'Exercises in this routine' })
    expect(scores(list)).toEqual(['[Single paradiddle: scale 0.9, least width none]', '[Single drag tap & buzz: scale 0.9, least width none]'])
    for (const score of list.querySelectorAll('[data-score]')) expect(score.parentElement!.style.width).toBe('460px')

    await tap('Add exercises')
    const picker = await screen.findByRole('dialog')
    expect(scores(picker)).toContain('[Rock beat – eighths: scale 0.9, least width none]')
    expect(scores(picker)).toContain('[Single drag tap & buzz: scale 0.9, least width none]')
  })

  // A picker shows every exercise there is, and most of them out of view.
  it('have their notation painted only once it is in view, in the list and in the picker, unlike the sheet', async () => {
    store(wide())
    open('/routines/r2/edit')
    const painted = (inside: HTMLElement) => [...new Set([...inside.querySelectorAll<HTMLElement>('[data-score]')].map((score) => score.dataset.painted))]
    expect(painted(screen.getByRole('list', { name: 'Exercises in this routine' }))).toEqual(['in view'])
    expect(painted(sheet())).toEqual(['at once'])

    await tap('Add exercises')
    expect(painted(await screen.findByRole('dialog'))).toEqual(['in view'])
  })
})

describe('practising', () => {
  it('draws the item being practised as the routine sheet does: at the sheet\'s scale, with the least width of the widest notation in the routine', async () => {
    store(wide())
    open('/routines/r2/practise')
    // 900 px for the drag at a scale of 1 is 1080 at the sheet's 1.2, for every item of the routine.
    expect(scores(await screen.findByRole('article'))).toEqual(['[Single paradiddle: scale 1.2, least width 1080]'])
    await tap('Next')
    expect(scores(screen.getByRole('article'))).toEqual(['[Single drag tap & buzz: scale 1.2, least width 1080]'])
  })

  it('is on paper as wide as the routine\'s sheet, whichever item is on it, and not A4 in shape', async () => {
    store(wide())
    open('/routines/r2/practise')
    const paper = await screen.findByRole('article')
    // 1080 px of notation, 8 px of the score's frame and 40 px of margin on each side.
    expect(paper.style.width).toBe('1176px')
    // No room is laid out here, so the paper is as high as what is on it: no A4 page of 1663 px.
    expect(paper.style.minHeight).toBe('0px')
    await tap('Next')
    expect(screen.getByRole('article').style.width).toBe('1176px')
  })

  it('asks for no notation before every least width in the routine is known, whichever item is on the page', async () => {
    widths.at1.paradiddle = undefined
    store(wide())
    open('/routines/r2/practise')
    const paper = await screen.findByRole('article')
    expect(within(paper).getByRole('heading', { name: '1. Single paradiddle' })).toBeTruthy()
    expect(scores(paper)).toEqual([])
    // Also not for the item whose own notation is measured: the page's width is not known yet.
    await tap('Next')
    expect(scores(screen.getByRole('article'))).toEqual([])
  })
})

describe('the Exercises page', () => {
  it('hands its score no least width: it is drawn into the room there is', async () => {
    open('/exercises/drag-buzz')
    expect((await screen.findByText(/least width/)).textContent).toBe('[Single drag tap & buzz: scale default, least width none]')
  })

  it('has all of its score painted at once', async () => {
    open('/exercises/drag-buzz')
    expect((await screen.findByText(/least width/)).dataset.painted).toBe('at once')
  })
})
