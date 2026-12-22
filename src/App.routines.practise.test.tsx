import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { MetronomeSettings } from './audio/metronome'
import type { Exercise } from './exercise/model'
import type { Routine, RoutineItem } from './routines/model'

// Practising a routine inside the app: its address, the history, the screen and the metronome.
// alphaTab does not run in jsdom, so the notation is a line that says what was asked for, with a drawing
// that has one staff line as alphaTab draws it. The metronome is the app's own down to its engine, which
// makes no sound here and only says what it was told.
vi.mock('./components/LazyScore', () => ({
  LazyScore: ({ exercise }: { exercise: Exercise }) => (
    <span>
      {`[notation: ${exercise.title} at ${exercise.tempo.start}]`}
      <svg>
        <rect />
      </svg>
    </span>
  ),
}))
vi.mock('./editor/SheetEditor', () => ({ default: () => null }))

/** What the metronome's engine was last told, and whether it is clicking. */
const engine = vi.hoisted(() => ({ settings: undefined as MetronomeSettings | undefined, running: false }))
vi.mock('./audio/metronome', async (original) => ({
  ...(await original<typeof import('./audio/metronome')>()),
  Metronome: class {
    audioContext = null
    get isRunning() {
      return engine.running
    }
    update(settings: MetronomeSettings) {
      engine.settings = settings
    }
    async start() {
      engine.running = true
    }
    stop() {
      engine.running = false
    }
    drainDue() {
      return []
    }
    dispose() {}
  },
}))

const ROUTINES = 'stick-figures.routines'
const EXERCISES = 'stick-figures.exercises'
const METRONOME = 'stick-figures.metronome'
const store = (...routines: Routine[]) => localStorage.setItem(ROUTINES, JSON.stringify(routines))
const routine = (id: string, name: string, ...items: RoutineItem[]): Routine => ({ id, name, items })
const own = (id: string, title: string, beats = 4) => ({
  exercise: { id, title, tempo: { start: 80 }, timeSignature: { beats, unit: 4 }, measures: [] } satisfies Exercise,
})
const storeOwn = (...items: ReturnType<typeof own>[]) => localStorage.setItem(EXERCISES, JSON.stringify(items))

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
  engine.settings = undefined
  engine.running = false
})

afterEach(() => vi.restoreAllMocks())

/** The app opened at `url`, with the browser's back button and reload. */
function open(url: string) {
  const start = (entry: string) => {
    const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [entry] })
    return { router, ...render(<RouterProvider router={router} />) }
  }
  let page = start(url)
  const path = () => page.router.state.location.pathname
  return {
    path,
    back: () => act(() => page.router.navigate(-1)),
    reload: () => {
      const here = path()
      page.unmount()
      page = start(here)
    },
  }
}

const tap = async (name: string | RegExp, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))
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
    expect(within(paper()).getByRole('heading', { name: '1. Single paradiddle' })).toBeTruthy()
  })

  it('cannot start practising an empty routine', () => {
    store(routine('r1', 'Warm-up'))
    open('/routines/r1')
    expect(button('Practise').disabled).toBe(true)
  })

  it('cannot start practising a routine whose exercises are all gone', () => {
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

  it('starts the title and the note where the staff lines start', () => {
    // jsdom lays nothing out, so the places are given: the paper's text starts at 44, a staff line at 87.
    const box = (left: number, width: number, height: number) => ({ left, width, height }) as DOMRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.tagName === 'rect' ? box(87, 591, 1.5) : box(44, 1076, 60)
    })
    store(warmUp())
    open('/routines/r1/practise')
    const indented = within(paper()).getByRole('heading').parentElement!
    expect(indented.style.paddingLeft).toBe('43px')
    expect(within(indented).getByText('Slow and even.')).toBeTruthy()
  })

  it('shows each exercise from its top, also after a long one was scrolled', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    paper().scrollTop = 400
    await tap('Next')
    expect(paper().scrollTop).toBe(0)
  })

  it('leaves out an item whose exercise is gone, and counts the others', async () => {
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

describe('what a practice leaves behind', () => {
  it('is nothing: a reload starts again at the first item with the metronome stopped', async () => {
    store(warmUp())
    const { reload, path } = open('/routines/r1/practise')
    const before = { ...localStorage }
    await tap('Next')
    await tap('Click')
    expect({ ...localStorage }).toEqual(before)
    reload()
    expect(path()).toBe('/routines/r1/practise')
    expect(place()).toMatch(/1 of 3$/)
    expect(button('Click')).toBeTruthy()
    expect(engine.running).toBe(false)
    expect(engine.settings).toMatchObject({ bpm: 66, beats: 4 })
    expect({ ...localStorage }).toEqual(before)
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
