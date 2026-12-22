import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { MetronomeSettings } from './audio/metronome'
import type { Exercise } from './exercise/model'
import type { Routine, RoutineItem } from './routines/model'

// The sidebar with the list of items while practising, inside the app (tests 11 and 15 of the spec, for
// practising). alphaTab does not run in jsdom, so the notation is a line that says what was asked for.
// The metronome is the app's own down to its engine, which only says what it was told.
vi.mock('./components/LazyScore', () => ({
  LazyScore: ({ exercise }: { exercise: Exercise }) => `[notation: ${exercise.title} at ${exercise.tempo.start}]`,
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
const store = (...routines: Routine[]) => localStorage.setItem(ROUTINES, JSON.stringify(routines))
const routine = (id: string, name: string, ...items: RoutineItem[]): Routine => ({ id, name, items })
/** Three items: the paradiddle twice, at its own tempo each time, around a built-in exercise in 6/8. */
const warmUp = () =>
  routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }, { id: 'i2', exerciseId: 'six-eight', tempo: 72 }, { id: 'i3', exerciseId: 'paradiddle', tempo: 104 })

/**
 * The width the screen has for the paper and the sidebar together. jsdom lays nothing out, so the test
 * says it: every element reports this width, and `resizeTo` tells whoever watches a size.
 */
let room = 0
const watchers = new Set<() => void>()
class WatchedSize implements ResizeObserver {
  private watched = new Set<Element>()
  private changed: () => void
  constructor(callback: ResizeObserverCallback) {
    const entry = (target: Element) => ({ target, contentRect: { width: room, height: 0 } }) as ResizeObserverEntry
    this.changed = () => callback([...this.watched].map(entry), this)
  }
  observe(target: Element) {
    this.watched.add(target)
    watchers.add(this.changed)
  }
  unobserve(target: Element) {
    this.watched.delete(target)
  }
  disconnect() {
    watchers.delete(this.changed)
  }
}
const resizeTo = (width: number) =>
  act(() => {
    room = width
    for (const changed of watchers) changed()
  })

/** What a 1180 px, a 820 px and a 2560 px wide window leave between the page's paddings. */
const LANDSCAPE = 1132
const PORTRAIT = 772
const VERY_WIDE = 2512

beforeEach(() => {
  localStorage.clear()
  engine.settings = undefined
  engine.running = false
  room = 0
  watchers.clear()
  vi.stubGlobal('ResizeObserver', WatchedSize)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => room)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function open(url: string) {
  const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [url] })
  render(<RouterProvider router={router} />)
}

const tap = async (name: string | RegExp, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))
const sidebar = () => screen.queryByRole('complementary', { name: 'Exercise list' })
/** Whether the sidebar stands beside the paper or floats over it. */
const placement = () => sidebar()?.getAttribute('data-placement')
/** The paper with the exercise being practised. */
const paper = () => screen.getByRole('article')
/** The top bar's line: the routine's name and where practice is in it. */
const place = () => screen.getByRole('heading', { level: 1 }).textContent

/** The rows of the sidebar, as they read. */
const rows = () => within(within(sidebar()!).getByRole('list', { name: 'Exercises in this routine' })).getAllByRole('button')
/** The row of the item being practised. */
const current = () => rows().filter((row) => row.getAttribute('aria-current'))

describe('the sidebar while practising', () => {
  it.each([PORTRAIT, LANDSCAPE, VERY_WIDE])('is closed when practice starts, at a width of %i px', (width) => {
    store(warmUp())
    room = width
    open('/routines/r1/practise')
    expect(sidebar()).toBeNull()
    const show = screen.getByRole('button', { name: 'Show list' })
    expect(show.getAttribute('aria-expanded')).toBe('false')
    // In the top bar, after the routine's name.
    expect(screen.getByRole('heading', { level: 1 }).compareDocumentPosition(show) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('banner').contains(show)).toBe(true)
  })

  it('is shown with Show list and hidden again with Hide list, and the paper stays', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Show list')
    const hide = screen.getByRole('button', { name: 'Hide list' })
    expect(hide.getAttribute('aria-expanded')).toBe('true')
    expect(hide.getAttribute('aria-controls')).toBe(sidebar()!.id)
    expect(sidebar()!.contains(paper())).toBe(false)
    expect(within(paper()).getByRole('heading', { name: '1. Single paradiddle' })).toBeTruthy()

    await userEvent.click(hide)
    expect(sidebar()).toBeNull()
    expect(within(paper()).getByRole('heading', { name: '1. Single paradiddle' })).toBeTruthy()
    expect(place()).toMatch(/1 of 3$/)
  })

  it('lists every item as its number and exercise name with its item tempo', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Show list')
    expect(rows().map((row) => row.textContent)).toEqual(['1. Single paradiddle 66 BPM', '2. 6/8 groove 72 BPM', '3. Single paradiddle 104 BPM'])
  })

  it('marks only the item being practised', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Show list')
    expect(current().map((row) => row.textContent)).toEqual(['1. Single paradiddle 66 BPM'])
    expect(current()[0].getAttribute('aria-current')).toBe('step')
    await tap('Next')
    await tap('Next')
    expect(current().map((row) => row.textContent)).toEqual(['3. Single paradiddle 104 BPM'])
  })

  it('shows each item at the tempo it is being practised at: a tempo tried for it stays in its row', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Show list')
    await tap('5 BPM faster')
    await tap('Next')
    expect(rows().map((row) => row.textContent)).toEqual(['1. Single paradiddle 71 BPM', '2. 6/8 groove 72 BPM', '3. Single paradiddle 104 BPM'])
  })

  it.each([
    ['standing', LANDSCAPE],
    ['floating', PORTRAIT],
  ])('a tap on a row moves to its item and leaves the sidebar as it is, %s', async (where, width) => {
    store(warmUp())
    room = width
    open('/routines/r1/practise')
    await tap('Show list')
    expect(placement()).toBe(where)

    await tap(/^3\. Single paradiddle/)
    expect(place()).toMatch(/3 of 3$/)
    expect(paper().textContent).toBe('3. Single paradiddle[notation: Single paradiddle at 104]')
    expect(engine.settings).toMatchObject({ bpm: 104, beats: 4 })
    expect(placement()).toBe(where)
    expect(current().map((row) => row.textContent)).toEqual(['3. Single paradiddle 104 BPM'])
    expect(screen.getByRole('button', { name: 'Hide list' })).toBeTruthy()

    await tap(/^2\. 6\/8 groove/)
    expect(place()).toMatch(/2 of 3$/)
    expect(engine.settings).toMatchObject({ bpm: 72, beats: 6 })
    expect(placement()).toBe(where)
  })

  it('a tap on a row is a move like any other: it stops a running click when the routine does not keep it running', async () => {
    store({ ...warmUp(), keepRunning: false })
    open('/routines/r1/practise')
    await tap('Show list')
    await tap('Click')
    expect(engine.running).toBe(true)
    await tap(/^2\. 6\/8 groove/)
    expect(engine.running).toBe(false)
  })

  it('keeps the item being practised in sight in a long list', async () => {
    const scrolled: (string | null)[] = []
    // As newer browsers have it: scrolling returns a promise.
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.textContent)
      return Promise.resolve() as unknown as void
    }
    try {
      store(warmUp())
      open('/routines/r1/practise')
      await tap('Next')
      await tap('Show list')
      expect(scrolled).toEqual(['2. 6/8 groove 72 BPM'])
      await tap('Next')
      expect(scrolled).toEqual(['2. 6/8 groove 72 BPM', '3. Single paradiddle 104 BPM'])
      await tap('Hide list')
      expect(sidebar()).toBeNull()
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView
    }
  })

  it('stands beside the paper where both fit, and floats over it below that width', async () => {
    store(warmUp())
    room = LANDSCAPE
    open('/routines/r1/practise')
    await tap('Show list')
    expect(placement()).toBe('standing')
    expect(sidebar()!.style.width).toBe('288px')

    // The sidebar's 288 px, 24 px between, and the 640 px the paper needs: 952 px.
    resizeTo(952)
    expect(placement()).toBe('standing')
    resizeTo(951)
    expect(placement()).toBe('floating')
    expect(sidebar()!.style.width).toBe('288px')
    resizeTo(PORTRAIT)
    expect(placement()).toBe('floating')
    resizeTo(VERY_WIDE)
    expect(placement()).toBe('standing')
    expect(sidebar()!.style.width).toBe('288px')
  })

  it('stays open through a change of width, at the item practice is at', async () => {
    store(warmUp())
    room = LANDSCAPE
    open('/routines/r1/practise')
    await tap('Show list')
    await tap(/^2\. 6\/8 groove/)
    const row = current()[0]

    resizeTo(PORTRAIT)
    expect(placement()).toBe('floating')
    expect(place()).toMatch(/2 of 3$/)
    // The same row as before, not a new one: the list was not taken away and put back.
    expect(current()[0]).toBe(row)

    resizeTo(LANDSCAPE)
    expect(placement()).toBe('standing')
    expect(current()[0]).toBe(row)
  })

  it('stays hidden through a change of width, and comes back in the place the new width gives it', async () => {
    store(warmUp())
    room = LANDSCAPE
    open('/routines/r1/practise')

    resizeTo(PORTRAIT)
    expect(sidebar()).toBeNull()
    await tap('Show list')
    expect(placement()).toBe('floating')

    await tap('Hide list')
    resizeTo(LANDSCAPE)
    expect(sidebar()).toBeNull()
    await tap('Show list')
    expect(placement()).toBe('standing')
  })

  it('does not hide on Escape or on a tap on the paper while it floats', async () => {
    store(warmUp())
    room = PORTRAIT
    open('/routines/r1/practise')
    await tap('Show list')
    await tap(/^2\. 6\/8 groove/)
    await userEvent.keyboard('{Escape}')
    await userEvent.click(paper())
    expect(placement()).toBe('floating')
  })

  it('is closed again when practice starts again, and nothing about it is stored', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    const before = { ...localStorage }
    await tap('Show list')
    await tap(/^2\. 6\/8 groove/)
    expect({ ...localStorage }).toEqual(before)
    expect({ ...sessionStorage }).toEqual({})
    expect(document.cookie).toBe('')

    await tap('Stop practising')
    await tap('Practise')
    expect(sidebar()).toBeNull()
    expect(screen.getByRole('button', { name: 'Show list' })).toBeTruthy()
    expect(place()).toMatch(/1 of 3$/)
  })
})

/** The line beside Next that says what comes next, as it reads; undefined when it is not shown. */
const upNext = () => screen.queryByText((_, element) => element?.tagName === 'P' && element.textContent.startsWith('Next:'))?.textContent
/** The row under the paper: Previous, the metronome and Next. */
const controls = () => [screen.getByRole('button', { name: 'Previous exercise' }), screen.getByRole('group', { name: 'Metronome' }), screen.getByRole('button', { name: /^(Next|Finish)$/ })]

describe('the line beside Next', () => {
  it('says what comes next and at which tempo while the sidebar is closed', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    expect(upNext()).toBe('Next: 2. 6/8 groove at 72')
    await tap('Next')
    expect(upNext()).toBe('Next: 3. Single paradiddle at 104')
  })

  it('is not shown while the sidebar is open, standing or floating: the list says it', async () => {
    store(warmUp())
    room = LANDSCAPE
    open('/routines/r1/practise')
    await tap('Show list')
    expect(upNext()).toBeUndefined()
    resizeTo(PORTRAIT)
    expect(upNext()).toBeUndefined()
    await tap('Hide list')
    expect(upNext()).toBe('Next: 2. 6/8 groove at 72')
  })

  it('is not shown on the last item, where nothing comes next', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Next')
    await tap('Next')
    expect(screen.getByRole('button', { name: 'Finish' })).toBeTruthy()
    expect(upNext()).toBeUndefined()
  })

  it('says the tempo the next item is being practised at, when another one was tried for it', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Next')
    await tap('5 BPM faster')
    await tap('Previous exercise')
    expect(upNext()).toBe('Next: 2. 6/8 groove at 77')
  })
})

describe('the row with Previous, the metronome and Next', () => {
  it('is outside what the sidebar shares with the paper, so the sidebar neither narrows nor covers it', async () => {
    store(warmUp())
    room = LANDSCAPE
    open('/routines/r1/practise')
    await tap('Show list')
    const shared = sidebar()!.parentElement!
    expect(shared.contains(paper())).toBe(true)
    for (const control of controls()) expect(shared.contains(control)).toBe(false)
    resizeTo(PORTRAIT)
    for (const control of controls()) expect(sidebar()!.parentElement!.contains(control)).toBe(false)
  })

  it('has the same parts in the same order with the sidebar open and closed, and with or without the line', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    const row = controls()[0].parentElement!
    const parts = () => [...row.children]
    const closed = parts()
    await tap('Show list')
    expect(parts()).toEqual(closed)
    await tap(/^3\. Single paradiddle/)
    await tap('Hide list')
    // On the last item Next is another button (Finish); the places in the row are the same.
    expect(parts().length).toBe(closed.length)
    expect(parts().slice(0, -1)).toEqual(closed.slice(0, -1))
  })
})
