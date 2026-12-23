import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Routine } from '../routines/model'
import { open, tap } from '../test/app'
import { engine, resetEngine } from '../test/metronomeEngine'
import { elsewhere, everythingStored, routine, store, stored, warmUpOfThree as warmUp } from '../test/routines'

// The tempo and Keep running while practising, inside the app. The notation is a line that says what was
// asked for, and the metronome is the app's own down to its engine, which only says what it was told.
vi.mock('../components/LazyScore', async () => ({ LazyScore: (await import('../test/notation')).NotationLine }))
vi.mock('../editor/SheetEditor', () => ({ default: () => null }))

vi.mock('../audio/metronome', async (original) => ({
  ...(await original<typeof import('../audio/metronome')>()),
  Metronome: (await import('../test/metronomeEngine')).SilentEngine,
}))

const METRONOME = 'stick-figures.metronome'

beforeEach(() => {
  localStorage.clear()
  resetEngine()
})

/** Another tab stores the routines: this one hears of it. */
const fromAnotherTab = (...routines: Routine[]) => elsewhere(() => store(...routines))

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
    const before = everythingStored()
    await tap('5 BPM faster')
    await tap('Click')
    await tap('Next')
    await tap('1 BPM slower')
    expect(everythingStored()).toEqual(before)
    expect(stored()).toEqual([warmUp()])
    await tap('Stop practising')
    expect(everythingStored()).toEqual(before)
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
    await reload()
    expect(tempoShown()).toBe('66BPM')
    expect(paper().textContent).toBe('1. Single paradiddle[notation: Single paradiddle at 66]')
  })
})

describe('Keep running', () => {
  it('is a switch beside the metronome, on for a routine that was stored without it', () => {
    store(warmUp())
    open('/routines/r1/practise')
    const before = everythingStored()
    expect(within(metronome()).getByRole('switch', { name: 'Keep running' })).toBe(keepRunning())
    expect(isOn(keepRunning())).toBe(true)
    // Showing it on stores nothing.
    expect(everythingStored()).toEqual(before)
  })
  it('is stored on its routine the moment it is toggled, and on no other', async () => {
    const other = routine('r2', 'Fills', { id: 'i9', exerciseId: 'shuffle', tempo: 70 })
    store(warmUp(), other)
    const { reload } = open('/routines/r1/practise')
    await userEvent.click(keepRunning())
    expect(isOn(keepRunning())).toBe(false)
    expect(stored()).toEqual([{ ...warmUp(), keepRunning: false }, other])
    await reload()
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

  // Before rule E12 a practice followed another tab that toggled Keep running. Like every change that
  // arrives while practising, the toggle now shows when practice is left.
  it('E12: is not toggled under a practice by another tab: that shows when practice is left', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Click')
    await fromAnotherTab({ ...warmUp(), keepRunning: false })
    expect(isOn(keepRunning())).toBe(true)
    await tap('Next')
    expect(engine.running).toBe(true)
    await tap('Stop practising')
    await tap('Practise')
    expect(isOn(keepRunning())).toBe(false)
  })

  it('E12: toggled while practising it takes effect at once and is saved, also for a routine that another tab has changed meanwhile', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Click')
    const renamed = { ...warmUp(), name: 'Evening' }
    await fromAnotherTab(renamed)
    await userEvent.click(keepRunning())
    expect(isOn(keepRunning())).toBe(false)
    expect(stored()).toEqual([{ ...renamed, keepRunning: false }])
    await tap('Next')
    expect(engine.running).toBe(false)
  })

  it('E12: toggled while practising a routine that another tab has deleted, it takes effect at once and is stored nowhere', async () => {
    store(warmUp())
    open('/routines/r1/practise')
    await tap('Click')
    await fromAnotherTab()
    await userEvent.click(keepRunning())
    expect(isOn(keepRunning())).toBe(false)
    await tap('Next')
    expect(engine.running).toBe(false)
    expect(everythingStored().records).toEqual([])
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
    await fromAnotherTab({ ...warmUp(), keepRunning: false })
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
    await fromAnotherTab({ ...warmUp(), keepRunning: false })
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
    await fromAnotherTab({ ...warmUp(), keepRunning: false })
    await tap('Cancel')
    await tap('Discard')
    expect(path()).toBe('/routines/r1')
    expect(stored()).toEqual([{ ...warmUp(), keepRunning: false }])
  })
})
