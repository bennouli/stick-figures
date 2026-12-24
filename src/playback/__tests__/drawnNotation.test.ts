import { describe, expect, it } from 'vitest'
import type { Beat, Exercise, Measure } from '../../exercise/model'
import { drawnBounds, quarters, type WrittenBar } from '../../test/drawnBounds'
import { type DrawnPlace, drawnNotation, placeIn } from '../drawnNotation'
import { Run } from '../run'
import { timeline } from '../timeline'

const beat = (): Beat => ({ duration: 4, notes: [{ instrument: 'snare' }] })
const bar = (more: Partial<Measure> = {}): Measure => ({ voices: [[beat(), beat(), beat(), beat()]], ...more })

/** The place after some beats of playback, at any tempo, in an exercise that is drawn like this. */
function placeAfter(measures: Measure[], lines: WrittenBar[][], { loop = false, steps = false } = {}): (beats: number) => DrawnPlace {
  const exercise: Exercise = { id: 'x', title: 'X', tempo: { start: 60 }, timeSignature: { beats: 4, unit: 4 }, measures }
  const run = new Run({ timeline: timeline(exercise), at: 0, bpm: 60, countIn: false, loop, click: { accents: [], subdivision: 1 } })
  const notation = drawnNotation(drawnBounds(lines))
  return (beats) => placeIn(notation, run.placeAt(beats), steps)!
}
const xAfter = (...asked: Parameters<typeof placeAfter>) => {
  const place = placeAfter(...asked)
  return (beats: number) => Math.round(place(beats).x * 10) / 10
}

describe('the playhead', () => {
  it('is on each beat when it sounds, and moves evenly in between (rule H1)', () => {
    const x = xAfter([bar()], [[quarters(0)]])
    expect([0, 0.5, 1, 1.25, 3].map(x)).toEqual([20, 30, 40, 45, 80])
  })

  it('goes on to the first beat of the next bar without a jump (rule H1)', () => {
    const x = xAfter([bar(), bar()], [[quarters(0), quarters(100)]])
    expect([3, 3.5, 3.99, 4].map(x)).toEqual([80, 100, 119.6, 120])
  })

  it('goes to the end of a line of music, and on from the start of the next (rule H3)', () => {
    const place = placeAfter([bar(), bar()], [[quarters(0)], [quarters(0)]])
    expect([place(3.5).x, place(3.5).bar.line]).toEqual([90, 0])
    expect([place(4).x, place(4).bar.line]).toEqual([20, 1])
  })

  it('goes to the bar line and then back where a repeat or the loop goes back (rule H3)', () => {
    const lines = [[quarters(0), quarters(100), quarters(200)]]
    const x = xAfter([bar(), bar({ repeatStart: true, repeatEnd: 2 }), bar()], lines, { loop: true })
    // The second bar twice, then the third, then all of it again.
    expect([7, 7.5, 8, 11.5, 12, 15.5, 16].map(x)).toEqual([180, 190, 120, 200, 220, 290, 20])
  })

  it('goes to the last bar line when it is the end', () => {
    expect(xAfter([bar()], [[quarters(0)]])(3.5)).toBe(90)
  })

  it('has the beats of both voices, however the feet are drawn (rule H3)', () => {
    const [hands, feet] = [quarters(0), { tick: 2.5 * 960, x: 72 }]
    // alphaTab gives one voice after the other.
    const x = xAfter([bar()], [[{ ...hands, beats: [...hands.beats, { tick: 0, x: 20 }, feet] }]])
    expect([2, 2.5, 2.75, 3].map(x)).toEqual([60, 72, 76, 80])
  })

  it('takes a grace note for a part of the beat after it', () => {
    const drawn = quarters(0)
    const x = xAfter([bar()], [[{ ...drawn, beats: [{ tick: 0, x: 8, graceType: 2 }, ...drawn.beats] }]])
    expect(x(0)).toBe(20)
  })

  it('goes through all of an empty bar, whose rest stands in the middle', () => {
    const x = xAfter([bar({ voices: [[{ duration: 1, notes: [] }]] })], [[{ x: 0, w: 100, beats: [{ tick: 0, x: 50, isRest: true }] }]])
    expect([0, 2, 4].map(x)).toEqual([5, 52.5, 100])
  })

  it('keeps to the time of a bar that has too few beats or too many (rule T1)', () => {
    const short = { x: 0, w: 100, beats: quarters(0).beats.slice(0, 2) }
    expect([1, 2.5].map(xAfter([bar({ voices: [[beat(), beat()]] })], [[short]]))).toEqual([40, 70])
    const long = { x: 0, w: 120, beats: [...quarters(0).beats, { tick: 4 * 960, x: 100 }] }
    expect([3.5, 4].map(xAfter([bar({ voices: [[beat(), beat(), beat(), beat(), beat()]] }), bar()], [[long, quarters(120)]]))).toEqual([90, 140])
  })

  it('stands on each beat until the next one when it steps (rule H4)', () => {
    const x = xAfter([bar(), bar()], [[quarters(0), quarters(100)]], { steps: true })
    expect([0, 0.9, 1, 3.9, 4].map(x)).toEqual([20, 20, 40, 80, 120])
  })

  it('is nowhere while its bar is not drawn', () => {
    const place = placeAfter([bar(), bar()], [[quarters(0)]])
    expect(place(5)).toBeUndefined()
  })
})

describe('the line of music to look at next (rule H5)', () => {
  const lines = [[quarters(0), quarters(100)], [quarters(0), quarters(100)], [quarters(0)]]
  const measures = [bar(), bar(), bar(), bar({ repeatEnd: 2 }), bar()]
  const after = (place: DrawnPlace) => place.after && place.after.from / 100

  it('is the one below, and in the last bar before a jump the one that is jumped to', () => {
    const place = placeAfter(measures, lines, { loop: true })
    expect([0, 4, 8, 12].map((beats) => after(place(beats)))).toEqual([1, 1, 2, 0])
    // The second time it goes on, and from the end back to the start.
    expect([28, 32].map((beats) => after(place(beats)))).toEqual([2, 0])
  })

  it('is none at the end', () => {
    expect(after(placeAfter(measures, lines)(32))).toBeUndefined()
  })
})
