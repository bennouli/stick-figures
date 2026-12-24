import { act, render, screen } from '@testing-library/react'
import { Profiler } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createListeners } from '../../lib/listeners'
import { drawnBounds, quarters, type WrittenBar } from '../../test/drawnBounds'
import { Playhead } from '../Playhead'
import { Run } from '../run'
import { timeline } from '../timeline'

const quarter = { duration: 4 as const, notes: [{ instrument: 'snare' as const }] }
const bar = { voices: [[quarter, quarter, quarter, quarter]] as [(typeof quarter)[]] }

let frames: FrameRequestCallback[]
beforeEach(() => {
  frames = []
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
})
afterEach(() => void vi.unstubAllGlobals())

/** An exercise of two bars that plays, a beat a second, over a drawing of it. */
function playing(lines: WrittenBar[][], { countIn = false } = {}) {
  const exercise = { id: 'x', title: 'X', tempo: { start: 60 }, timeSignature: { beats: 4, unit: 4 as const }, measures: [bar, bar] }
  const run = new Run({ timeline: timeline(exercise), at: 0, bpm: 60, countIn, loop: true, click: { accents: [], subdivision: 1 } })
  let seconds: number | null = 0
  const drawn = createListeners()
  const score = { renderer: { boundsLookup: drawnBounds(lines) }, postRenderFinished: { on: (listener: () => void) => drawn.add(listener) } }
  const commits = vi.fn()
  const position = () => (seconds === null ? null : run.placeAt(seconds))
  render(
    <Profiler id="playhead" onRender={commits}>
      <Playhead score={score as unknown as Parameters<typeof Playhead>[0]['score']} position={position} />
    </Profiler>,
  )
  return {
    commits,
    /** What is seen in the frame at this time. */
    at: (time: number | null) => {
      seconds = time
      for (const frame of frames.splice(0)) frame(0)
      return seen()
    },
    draw: (lines: WrittenBar[][]) => {
      score.renderer.boundsLookup = drawnBounds(lines)
      act(() => drawn.tell())
    },
  }
}

/** The left edge of the tint and the middle of the line, and how far down both are. null: nothing is seen. */
function seen() {
  const playhead = screen.getByTestId('playhead')
  if (playhead.hidden) return null
  const [tint, line] = [...playhead.children].map((el) => /translate\((.+)px, (.+)px\)/.exec((el as HTMLElement).style.transform)!.slice(1).map(Number))
  expect(tint[1]).toBe(line[1])
  return { bar: tint[0], line: line[0] + 1.5, top: line[1] }
}

describe('Playhead', () => {
  it('moves with the sound and tints the bar that plays (rule H1), over a line break and back (rule H3)', () => {
    const { at } = playing([[quarters(0)], [quarters(50)]])
    expect(at(0)).toEqual({ bar: 0, line: 20, top: 10 })
    expect(at(1.5)).toEqual({ bar: 0, line: 50, top: 10 })
    expect(at(4)).toEqual({ bar: 50, line: 70, top: 110 })
    expect(at(8)).toEqual({ bar: 0, line: 20, top: 10 })
  })

  it('stands at the start during the count-in (rule H6)', () => {
    const { at } = playing([[quarters(0), quarters(100)]], { countIn: true })
    expect([at(0), at(2), at(3.9)]).toEqual(Array(3).fill({ bar: 0, line: 20, top: 10 }))
    expect(at(5)).toEqual({ bar: 0, line: 40, top: 10 })
  })

  it('goes by the latest drawing (rule H2)', () => {
    const { at, draw } = playing([[quarters(0), quarters(100)]])
    expect(at(4)).toEqual({ bar: 100, line: 120, top: 10 })
    draw([[quarters(10)], [quarters(10)]])
    expect(at(4)).toEqual({ bar: 10, line: 30, top: 110 })
  })

  it('steps from beat to beat with reduced motion (rule H4)', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion: reduce') }))
    const { at } = playing([[quarters(0), quarters(100)]])
    expect([at(1)!.line, at(1.9)!.line, at(2)!.line]).toEqual([40, 40, 60])
  })

  it('is not there for assistive technology, and draws no component per frame (rule H6)', () => {
    const { at, commits } = playing([[quarters(0), quarters(100)]])
    for (let time = 0; time < 8; time += 0.1) at(time)
    expect(commits).toHaveBeenCalledOnce()
    expect(screen.getByTestId('playhead').getAttribute('aria-hidden')).toBe('true')
  })

  it('is not seen while nothing is heard', () => {
    const { at } = playing([[quarters(0), quarters(100)]])
    expect(at(1)).not.toBeNull()
    expect(at(null)).toBeNull()
  })
})
