import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Beat, Duration, Exercise, Instrument } from '../../exercise/model'
import type { PlaybackState } from '../../playback/playback'
import type { Cursor } from '../sheet'
import { SheetSurface } from '../SheetSurface'

// A stand-in for alphaTab: lays every bar out at a known place, so taps and boxes can be checked.
// Bar i spans x = 200·i … 200·i+200, staff y = 50 … 150; beat j of a voice sits at x = 200·i + 20 + 40·j, 10 wide.
const fake = vi.hoisted(() => {
  type R = { x: number; y: number; w: number; h: number }
  const state = { texts: [] as string[], beats: [] as number[][] }
  const staffOf = (bar: number): R => ({ x: bar * 200, y: 50, w: 200, h: 100 })
  class AlphaTabApi {
    handlers = new Set<() => void>()
    renderFinished = { on: (h: () => void) => this.handlers.add(h), off: (h: () => void) => this.handlers.delete(h) }
    postRenderFinished = { on: () => () => {} }
    renderer = { boundsLookup: null }
    score: unknown = null
    boundsLookup: unknown = null
    tex(t: string) {
      state.texts.push(t)
      const bars = state.beats.map((counts, index) => ({
        index,
        voices: counts.map(() => ({ beats: [] as unknown[] })),
      }))
      const beat = (bar: (typeof bars)[number], j: number) => ({ graceType: 0, voice: { bar }, rect: { x: bar.index * 200 + 20 + 40 * j, y: 60, w: 10, h: 40 } })
      bars.forEach((bar) => bar.voices.forEach((v, vi) => (v.beats = Array.from({ length: state.beats[bar.index][vi] }, (_, j) => beat(bar, j)))))
      this.score = { tracks: [{ staves: [{ bars }] }] }
      type B = ReturnType<typeof beat>
      this.boundsLookup = {
        findBeat: (b: B) => ({ realBounds: b.rect, barBounds: { realBounds: staffOf(b.voice.bar.index) } }),
        getBeatAtPos: (x: number) => (bars[Math.floor(x / 200)]?.voices[0].beats[0] as B) ?? null,
        staffSystems: [{ realBounds: { x: 0, y: 20, w: 800, h: 150 } }],
      }
      this.handlers.forEach((h) => h())
    }
    destroy() {}
  }
  return { state, AlphaTabApi }
})

vi.mock('@coderline/alphatab', () => ({ AlphaTabApi: fake.AlphaTabApi, NotationElement: {} }))
vi.mock('../../components/alphaTabSettings', () => ({ alphaTabSettings: () => ({}) }))

const rest = (duration: Duration): Beat => ({ duration, notes: [] })
const hit = (duration: Duration, ...drums: Instrument[]): Beat => ({ duration, notes: drums.map((instrument) => ({ instrument })) })
const exercise = (...bars: Beat[][][]): Exercise => ({
  id: 'test',
  title: 'Test',
  tempo: { start: 80 },
  timeSignature: { beats: 4, unit: 4 },
  measures: bars.map((voices) => ({ voices: voices as [Beat[]] })),
})
const fourQuarters = () => [hit(4, 'snare'), hit(4, 'snare'), hit(4, 'snare'), hit(4, 'snare')]

const scrollTo = vi.fn()
beforeEach(() => {
  fake.state.texts = []
  scrollTo.mockClear()
  Element.prototype.scrollTo = scrollTo as unknown as typeof Element.prototype.scrollTo
})

function setup(ex: Exercise, cursor: Cursor = { measure: 0, voice: 0, beat: 0 }, voices: 'single' | 'separate' = 'single') {
  fake.state.beats = ex.measures.map((m) => m.voices.map((v) => Math.max(1, v.length)))
  const onSelect = vi.fn()
  const onToggleControls = vi.fn()
  const props = { ex, cursor, voices, onSelect, controls: true, onToggleControls }
  const { rerender } = render(<SheetSurface {...props} />)
  return {
    onSelect,
    onToggleControls,
    move: (c: Cursor) => rerender(<SheetSurface {...props} cursor={c} />),
    /** Playback starts or stops, with the cursor somewhere. */
    playback: (state: PlaybackState, c = cursor) => rerender(<SheetSurface {...props} cursor={c} playback={{ state, position: () => null }} />),
  }
}

const box = (el: HTMLElement) => ({ left: parseFloat(el.style.left), width: parseFloat(el.style.width), top: parseFloat(el.style.top) })
const tapAt = (x: number, y: number) => {
  const sheet = screen.getByTestId('sheet')
  fireEvent.pointerDown(sheet, { clientX: x, clientY: y })
  fireEvent.click(sheet, { clientX: x, clientY: y })
}

describe('the sheet surface', () => {
  it('renders the exercise as edited, merging nothing itself', () => {
    setup(exercise([fourQuarters(), [hit(1, 'kick')]]))
    expect(fake.state.texts.at(-1)!.match(/\\voice/g)).toHaveLength(2)
  })

  it('shows feet rests with separate voices', () => {
    setup(exercise([fourQuarters(), [rest(1)]]), undefined, 'separate')
    expect(fake.state.texts.at(-1)).toContain('restdisplaypitch')
  })

  it('puts the cursor box over the cursor beat, a bit wider than it', () => {
    const { move } = setup(exercise([fourQuarters()]), { measure: 0, voice: 0, beat: 2 })
    expect(box(screen.getByTestId('cursor'))).toEqual({ left: 100 - 4, width: 18 + 8, top: 50 })
    move({ measure: 0, voice: 0, beat: 4 })
    expect(box(screen.getByTestId('cursor')).left).toBe(140 + 10 - 4)
  })

  it('colours the cursor by voice: yellow for the hands, blue for the feet', () => {
    const ex = exercise([fourQuarters(), [hit(2, 'kick'), hit(2, 'kick')]])
    const { move } = setup(ex)
    expect(screen.getByTestId('cursor').className).toContain('border-brand')
    move({ measure: 0, voice: 1, beat: 1 })
    expect(screen.getByTestId('cursor').className).toContain('border-voice-feet')
  })

  it('highlights the first rest of an empty voice', () => {
    setup(exercise([[]]))
    expect(box(screen.getByTestId('cursor')).left).toBe(20 - 4)
  })

  it('selects the nearest beat of the tapped bar', () => {
    const { onSelect } = setup(exercise([fourQuarters()], [fourQuarters()]))
    tapAt(200 + 105, 80)
    expect(onSelect).toHaveBeenCalledWith({ measure: 1, voice: 0, beat: 2 })
  })

  it('picks the feet in the lower part of a two-voice bar', () => {
    const { onSelect } = setup(exercise([fourQuarters(), [hit(2, 'kick'), hit(2, 'kick')]]))
    tapAt(65, 140)
    expect(onSelect).toHaveBeenCalledWith({ measure: 0, voice: 1, beat: 1 })
  })

  it('does not select after a press that travelled (a drag or scroll)', () => {
    const { onSelect } = setup(exercise([fourQuarters()]))
    const sheet = screen.getByTestId('sheet')
    fireEvent.pointerDown(sheet, { clientX: 20, clientY: 80 })
    fireEvent.click(sheet, { clientX: 60, clientY: 80 })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('ignores taps outside any bar', () => {
    const { onSelect } = setup(exercise([fourQuarters()]))
    tapAt(900, 80)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('marks a bar with the wrong length and says so in the info line', () => {
    setup(exercise([[hit(4, 'snare')]], [fourQuarters()]))
    expect(screen.getByText('3 quarters missing')).toBeTruthy()
    expect(screen.getByText(/Bar 1\/2/).textContent).toBe('Bar 1/2 · 1 bar with wrong length')
  })

  it('keeps room for two lines of bars', () => {
    setup(exercise([fourQuarters()]))
    expect(screen.getByTestId('sheet').style.minHeight).toContain(`${20 + 300 + 20 + 48}px`)
  })

  it('scrolls the cursor beat into view', () => {
    setup(exercise([fourQuarters()]))
    expect(scrollTo).toHaveBeenCalledWith({ top: 50 + 100 + 24 + 36, behavior: 'smooth' })
  })

  it('has the playhead while it plays, behind the notation and the cursor, which stays (rules H1 and H7)', () => {
    const { playback } = setup(exercise([fourQuarters()]))
    playback('loading')
    expect(screen.queryByTestId('playhead')).toBeNull()
    playback('playing')
    const layers = [...screen.getByTestId('cursor').parentElement!.children]
    expect(layers.map((layer) => layer.getAttribute('data-testid'))).toEqual(['playhead', null, 'cursor'])
    playback('stopped')
    expect(screen.queryByTestId('playhead')).toBeNull()
  })

  it('leaves the scrolling to the playhead while it plays, also when the cursor moves, and goes back to the cursor after that (rules H7 and P1)', () => {
    const { playback } = setup(exercise([fourQuarters()]))
    scrollTo.mockClear()
    playback('playing')
    playback('playing', { measure: 0, voice: 0, beat: 2 })
    expect(scrollTo).not.toHaveBeenCalled()
    playback('stopped', { measure: 0, voice: 0, beat: 2 })
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 50 + 100 + 24 + 36, behavior: 'smooth' })
  })

  it('jumps back to the cursor with reduced motion (rule H4)', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion: reduce') }))
    setup(exercise([fourQuarters()]))
    vi.unstubAllGlobals()
    expect(scrollTo).toHaveBeenCalledWith({ top: 50 + 100 + 24 + 36, behavior: 'instant' })
  })

  it('a tap on the info line does not select the beat behind it', () => {
    const { onSelect } = setup(exercise([fourQuarters()]))
    const line = screen.getByText('Bar 1/1')
    fireEvent.pointerDown(line, { clientX: 105, clientY: 80 })
    fireEvent.click(line, { clientX: 105, clientY: 80 })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('toggles the controls without selecting', () => {
    const { onSelect, onToggleControls } = setup(exercise([fourQuarters()]))
    fireEvent.click(screen.getByRole('button', { name: /Hide controls/ }))
    expect(onToggleControls).toHaveBeenCalledOnce()
    expect(onSelect).not.toHaveBeenCalled()
  })
})
