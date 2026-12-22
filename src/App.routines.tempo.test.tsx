import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { MetronomeSettings } from './audio/metronome'
import type { Exercise } from './exercise/model'
import type { Routine, RoutineItem } from './routines/model'

// The tempo and Keep running while practising, inside the app. The notation is a line that says what was
// asked for, and the metronome is the app's own down to its engine, which only says what it was told.
vi.mock('./components/LazyScore', () => ({
  LazyScore: ({ exercise }: { exercise: Exercise }) => <span>{`[notation: ${exercise.title} at ${exercise.tempo.start}]`}</span>,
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
const METRONOME = 'stick-figures.metronome'
const store = (...routines: Routine[]) => localStorage.setItem(ROUTINES, JSON.stringify(routines))
const stored = () => JSON.parse(localStorage.getItem(ROUTINES) ?? '[]') as Routine[]
const routine = (id: string, name: string, ...items: RoutineItem[]): Routine => ({ id, name, items })

/** Three items: the paradiddle twice, at its own tempo each time, around a built-in exercise in 6/8. */
const warmUp = (): Routine =>
  routine('r1', 'Warm-up', { id: 'i1', exerciseId: 'paradiddle', tempo: 66 }, { id: 'i2', exerciseId: 'six-eight', tempo: 72 }, { id: 'i3', exerciseId: 'paradiddle', tempo: 104 })

beforeEach(() => {
  localStorage.clear()
  engine.settings = undefined
  engine.running = false
})

/** The app opened at `url`, with a reload. */
function open(url: string) {
  const start = (entry: string) => {
    const router = createMemoryRouter([{ path: '*', Component: App }], { initialEntries: [entry] })
    return { router, ...render(<RouterProvider router={router} />) }
  }
  let page = start(url)
  const path = () => page.router.state.location.pathname
  return {
    path,
    reload: () => {
      const here = path()
      page.unmount()
      page = start(here)
    },
  }
}

/** Another tab stores the routines: this one hears of it. */
const fromAnotherTab = (...routines: Routine[]) => {
  store(...routines)
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: ROUTINES })))
}

const tap = async (name: string | RegExp, role = 'button') => userEvent.click(await screen.findByRole(role, { name }))
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const paper = () => screen.getByRole('article')
const place = () => screen.getByRole('heading', { level: 1 }).textContent
const metronome = () => screen.getByRole('group', { name: 'Metronome' })
/** The tempo as the metronome shows it, with the line under it. */
const tempoShown = () => within(metronome()).getByRole('status').textContent
const keepRunning = () => screen.getByRole('switch', { name: 'Keep running' })
const isOn = (toggle: HTMLElement) => toggle.getAttribute('aria-checked') === 'true'

describe('the tempo while practising', () => {
  it('is changed by −5, −1, +1 and +5 beside the metronome, and the metronome and the tempo mark follow', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    const steps = within(metronome())
      .getAllByRole('button')
      .map((b) => [b.textContent, b.getAttribute('aria-label')])
    expect(steps).toEqual([
      ['Click', null],
      ['−5', '5 BPM slower'],
      ['−1', '1 BPM slower'],
      ['+1', '1 BPM faster'],
      ['+5', '5 BPM faster'],
    ])
    await tap('5 BPM faster')
    expect(tempoShown()).toMatch(/^71/)
    expect(engine.settings).toMatchObject({ bpm: 71, beats: 4 })
    expect(paper().textContent).toBe('1. Single paradiddle[notation: Single paradiddle at 71]')
    await tap('1 BPM faster')
    expect(tempoShown()).toMatch(/^72/)
    await tap('5 BPM slower')
    await tap('5 BPM slower')
    await tap('1 BPM slower')
    expect(tempoShown()).toMatch(/^61/)
    expect(engine.settings).toMatchObject({ bpm: 61 })
    expect(paper().textContent).toBe('1. Single paradiddle[notation: Single paradiddle at 61]')
    expect(engine.running).toBe(false)
  })
  it("stays inside the metronome's range", async () => {
    store(routine('r1', 'Edges', { id: 'i1', exerciseId: 'paradiddle', tempo: 22 }, { id: 'i2', exerciseId: 'paradiddle', tempo: 298 }))
    open('/routines/r1/practise')
    await tap('5 BPM slower')
    expect(tempoShown()).toMatch(/^20/)
    expect(engine.settings).toMatchObject({ bpm: 20 })
    await tap('Next')
    await tap('5 BPM faster')
    expect(tempoShown()).toMatch(/^300/)
    expect(engine.settings).toMatchObject({ bpm: 300 })
  })

  it("shows the routine's own item tempo small under a changed tempo, and BPM under an unchanged one", async () => {
    store(warmUp())
    open('/routines/r1/practise')
    expect(tempoShown()).toBe('66BPM')
    await tap('1 BPM faster')
    expect(tempoShown()).toBe('67routine: 66')
    await tap('5 BPM faster')
    expect(tempoShown()).toBe('72routine: 66')
    // Back at the item tempo there is nothing to tell apart.
    await tap('5 BPM slower')
    await tap('1 BPM slower')
    expect(tempoShown()).toBe('66BPM')
    await tap('Next')
    expect(tempoShown()).toBe('72BPM')
  })

  it('lasts for that practice: it belongs to its item, and coming back to the item shows it again', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('5 BPM faster')
    await tap('Next')
    expect(tempoShown()).toBe('72BPM')
    await tap('Next')
    // The same exercise again, as another item: its tempo is its own.
    expect(tempoShown()).toBe('104BPM')
    await tap('1 BPM slower')
    await tap('Previous exercise')
    await tap('Previous exercise')
    expect(tempoShown()).toBe('71routine: 66')
    expect(engine.settings).toMatchObject({ bpm: 71, beats: 4 })
    expect(paper().textContent).toBe('1. Single paradiddle[notation: Single paradiddle at 71]')
    await tap('Next')
    await tap('Next')
    expect(tempoShown()).toBe('103routine: 104')
  })

  it('is never stored: not on the item, and not as the tempo of the Metronome tab', async () => {
    const mine = { bpm: 132, beats: 3, subdivision: 2, accents: [2, 0, 1], volume: 0.5, subdivisionVolume: 0.5 }
    localStorage.setItem(METRONOME, JSON.stringify(mine))
    store(warmUp())
    open('/routines/r1/practise')
    const before = { ...localStorage }
    await tap('5 BPM faster')
    await tap('Click')
    await tap('Next')
    await tap('1 BPM slower')
    expect({ ...localStorage }).toEqual(before)
    expect(stored()).toEqual([warmUp()])
    await tap('Stop practising')
    expect({ ...localStorage }).toEqual(before)
    await tap('Metronome', 'link')
    expect(screen.getByText('132')).toBeTruthy()
  })

  it('is never asked about: practice is left at once, and the routine sheet has the item tempos', async () => {
    store(warmUp())
    const { path } = open('/routines/r1/practise')
    await tap('5 BPM faster')
    await tap('Stop practising')
    expect(path()).toBe('/routines/r1')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(paper().textContent).toContain('[notation: Single paradiddle at 66]')
  })

  it('is gone on the next practice, which starts from the item tempo', async () => {
    store(warmUp())
    const { reload } = open('/routines/r1')
    await tap('Practise')
    await tap('5 BPM faster')
    expect(tempoShown()).toBe('71routine: 66')
    await tap('Stop practising')
    await tap('Practise')
    expect(tempoShown()).toBe('66BPM')
    expect(engine.settings).toMatchObject({ bpm: 66 })
    await tap('5 BPM faster')
    reload()
    expect(tempoShown()).toBe('66BPM')
    expect(paper().textContent).toBe('1. Single paradiddle[notation: Single paradiddle at 66]')
  })
})

describe('Keep running', () => {
  it('is a switch beside the metronome, on for a routine that was stored without it', () => {
    store(warmUp())
    open('/routines/r1/practise')
    const before = { ...localStorage }
    expect(within(metronome()).getByRole('switch', { name: 'Keep running' })).toBe(keepRunning())
    expect(isOn(keepRunning())).toBe(true)
    // Showing it on stores nothing.
    expect({ ...localStorage }).toEqual(before)
  })
  it('is stored on its routine the moment it is toggled, and on no other', async () => {
    const other = routine('r2', 'Fills', { id: 'i9', exerciseId: 'shuffle', tempo: 70 })
    store(warmUp(), other)
    const { reload } = open('/routines/r1/practise')
    await userEvent.click(keepRunning())
    expect(isOn(keepRunning())).toBe(false)
    expect(stored()).toEqual([{ ...warmUp(), keepRunning: false }, other])
    reload()
    expect(isOn(keepRunning())).toBe(false)
    await userEvent.click(keepRunning())
    expect(isOn(keepRunning())).toBe(true)
    expect(stored()).toEqual([{ ...warmUp(), keepRunning: true }, other])
  })

  it('is toggled by a tap on its label too', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await userEvent.click(screen.getByText('Keep running'))
    expect(isOn(keepRunning())).toBe(false)
    expect(stored()[0].keepRunning).toBe(false)
  })
  it('on: a running click carries on through a move, at the new tempo', async () => {
    store({ ...warmUp(), keepRunning: true })
    open('/routines/r1/practise')
    expect(isOn(keepRunning())).toBe(true)
    await tap('Click')
    await tap('Next')
    expect(engine.running).toBe(true)
    expect(engine.settings).toMatchObject({ bpm: 72, beats: 6 })
    await tap('Previous exercise')
    expect(engine.running).toBe(true)
    expect(engine.settings).toMatchObject({ bpm: 66, beats: 4 })
    expect(button('Stop')).toBeTruthy()
  })

  it('off: a move stops a running click, and the metronome is pointed at the new item all the same', async () => {
    store({ ...warmUp(), keepRunning: false })
    open('/routines/r1/practise')
    expect(isOn(keepRunning())).toBe(false)
    await tap('Click')
    expect(engine.running).toBe(true)
    await tap('Next')
    expect(engine.running).toBe(false)
    expect(button('Click')).toBeTruthy()
    expect(engine.settings).toMatchObject({ bpm: 72, beats: 6 })
    await tap('Click')
    await tap('Previous exercise')
    expect(engine.running).toBe(false)
    expect(engine.settings).toMatchObject({ bpm: 66, beats: 4 })
  })

  it('off: only a move stops the click, not a tempo step and not the switch itself', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Click')
    await userEvent.click(keepRunning())
    expect(engine.running).toBe(true)
    await tap('5 BPM faster')
    expect(engine.running).toBe(true)
    expect(engine.settings).toMatchObject({ bpm: 71 })
    await tap('Next')
    expect(engine.running).toBe(false)
  })

  it('takes effect from the next move when it is toggled in the middle of a practice, which goes on as it was', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Next')
    await tap('5 BPM faster')
    await tap('Click')
    await userEvent.click(keepRunning())
    // The routine was stored anew under the practice: the place and the tempo tried are still there.
    expect(place()).toMatch(/2 of 3$/)
    expect(tempoShown()).toBe('77routine: 72')
    await tap('Next')
    expect(engine.running).toBe(false)
    await userEvent.click(keepRunning())
    await tap('Click')
    await tap('Previous exercise')
    expect(engine.running).toBe(true)
    expect(tempoShown()).toBe('77routine: 72')
    expect(engine.settings).toMatchObject({ bpm: 77, beats: 6 })
  })

  it('follows another tab that toggles it', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Click')
    fromAnotherTab({ ...warmUp(), keepRunning: false })
    expect(isOn(keepRunning())).toBe(false)
    await tap('Next')
    expect(engine.running).toBe(false)
  })
})

describe('Keep running and edit state', () => {
  const nameField = () => screen.findByRole('textbox', { name: 'Routine name' })

  it('starts on for a new routine', async () => {
    open('/routines')
    await tap('New routine')
    await nameField()
    await tap('Add exercises')
    await tap(/^Single paradiddle/)
    await tap('Done')
    await tap('Save')
    await tap('Practise')
    expect(isOn(keepRunning())).toBe(true)
    await tap('Click')
    await tap('Finish')
    expect(stored()[0].keepRunning ?? true).toBe(true)
  })

  it('is not what Save saves: a toggle made while the routine was being edited stays', async () => {
    store(warmUp())
    const { path } = open('/routines/r1/edit')
    await userEvent.type(await nameField(), ' for Tuesday')
    fromAnotherTab({ ...warmUp(), keepRunning: false })
    await tap('Save')
    expect(path()).toBe('/routines/r1')
    expect(stored()).toEqual([{ ...warmUp(), name: 'Warm-up for Tuesday', keepRunning: false }])
    await tap('Practise')
    expect(isOn(keepRunning())).toBe(false)
  })

  it('is kept by Save as it was toggled while practising', async () => {
    store(warmUp())
    const { path } = open('/routines/r1/practise')
    await userEvent.click(keepRunning())
    await tap('Stop practising')
    await tap('Edit')
    await userEvent.type(await nameField(), '!')
    await tap('Save')
    expect(path()).toBe('/routines/r1')
    expect(stored()).toEqual([{ ...warmUp(), name: 'Warm-up!', keepRunning: false }])
  })

  it('does not make the routine dirty: edit state is left without the Discard question', async () => {
    store(warmUp())
    const { path } = open('/routines/r1/edit')
    await nameField()
    fromAnotherTab({ ...warmUp(), keepRunning: false })
    await tap('Cancel')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(path()).toBe('/routines/r1')
    // Cancel gives nothing back either: the toggle was never edit state's.
    expect(stored()).toEqual([{ ...warmUp(), keepRunning: false }])
    await tap('Edit')
    await nameField()
    await tap('Exercises', 'link')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(path()).toBe('/exercises')
  })

  it('is not brought back by Discard', async () => {
    store(warmUp())
    const { path } = open('/routines/r1/edit')
    await userEvent.type(await nameField(), ' for Tuesday')
    fromAnotherTab({ ...warmUp(), keepRunning: false })
    await tap('Cancel')
    await tap('Discard')
    expect(path()).toBe('/routines/r1')
    expect(stored()).toEqual([{ ...warmUp(), keepRunning: false }])
  })
})
