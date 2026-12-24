import { describe, expect, it } from 'vitest'
import type { Beat, Exercise, Instrument, Measure } from '../../exercise/model'
import { type DueClick, type DueStroke, Run } from '../run'
import { timeline } from '../timeline'

const quarter = (instrument: Instrument, more: Partial<Beat> = {}): Beat => ({ duration: 4, notes: [{ instrument }], ...more })
const rest: Beat = { duration: 4, notes: [] }
const bar = (...beats: Beat[]): Measure => ({ voices: [beats] })
const exercise = (measures: Measure[], timeSignature: Exercise['timeSignature'] = { beats: 4, unit: 4 }): Exercise => ({ id: 'x', title: 'X', tempo: { start: 60 }, timeSignature, measures })

/** The ticks of a bar of 4/4. */
const BAR = 4 * 3360
/** Four different drums, one on each beat. */
const FOUR = exercise([bar(quarter('snare'), quarter('tomHigh'), quarter('tomMid'), quarter('tomFloor'))])
/** A flam on one, and nothing after it. */
const FLAM = exercise([bar(quarter('snare', { grace: 1 }), rest, rest, rest)])

/** A run at 120 that begins at 1 s, looked at every 25 ms, as the page does. */
function running(ex: Exercise, options: Partial<ConstructorParameters<typeof Run>[0]> = {}) {
  const run = new Run({ timeline: timeline(ex), at: 1, bpm: 120, countIn: false, loop: true, click: { accents: [2, 1, 1, 1], subdivision: 1 }, ...options })
  let now = 0.8
  const strokes: (DueStroke & { asked: number })[] = []
  const clicks: (DueClick & { asked: number })[] = []
  const look = () => {
    const due = run.due(now)
    strokes.push(...due.strokes.map((stroke) => ({ ...stroke, asked: now })))
    clicks.push(...due.clicks.map((click) => ({ ...click, asked: now })))
  }
  look()
  return {
    run,
    strokes,
    clicks,
    /** Time passes up to `time`. */
    to(time: number) {
      while (now < time - 1e-9) {
        now = Math.min(time, now + 0.025)
        look()
      }
    },
    /** Time passes up to `time` while the page is busy. */
    jumpTo(time: number) {
      now = time
      look()
    },
    /** When strokes sound, in milliseconds. */
    times: () => strokes.map(({ at }) => Math.round(at * 1000)),
    clickTimes: () => clicks.map(({ time }) => Math.round(time * 1000)),
  }
}

describe('what a run hands out', () => {
  it('is due 200 ms ahead at most, in the order it sounds (rule C3)', () => {
    const { to, strokes, clicks } = running(exercise([bar(quarter('snare', { grace: 3 }), quarter('kick'), quarter('snare', { grace: 2 }), quarter('snare'))]))
    to(9)
    for (const { at, asked } of strokes.slice(4)) {
      expect(at - asked).toBeLessThanOrEqual(0.2)
      expect(at - asked).toBeGreaterThan(0.17)
    }
    for (const { time, asked } of clicks.slice(1)) expect(time - asked).toBeLessThanOrEqual(0.2)
    expect(strokes.map(({ at }) => at)).toEqual(strokes.map(({ at }) => at).sort((a, b) => a - b))
  })

  it('leaves out what is more than 30 ms late, and goes on in time (rule C3)', () => {
    const { to, jumpTo, times, clickTimes } = running(FOUR)
    to(1.1)
    // The beats at 1500 and 2000 have passed by then. The one at 2500 is only 20 ms late.
    jumpTo(2.52)
    to(2.9)
    expect(times()).toEqual([1000, 2500, 3000])
    expect(clickTimes()).toEqual([1000, 2500, 3000])
  })

  it('starts with the first bar and plays the exercise again without a gap, also after a hundred times (rules P1 and P5)', () => {
    const { to, times, strokes } = running(FOUR)
    to(200.9)
    expect(times()).toEqual(Array.from({ length: 401 }, (_, i) => 1000 + i * 500))
    expect(strokes.slice(0, 5).map(({ drum }) => drum)).toEqual(['snare', 'tomHigh', 'tomMid', 'tomFloor', 'snare'])
  })

  it('has the grace notes of the first beat before the start, and those across the loop, each once (rules T4 and P5)', () => {
    const { to, times } = running(FLAM)
    to(5.7)
    expect(times()).toEqual([970, 1000, 2970, 3000, 4970, 5000])
  })

  it('has them during the count-in, too (rules T4 and P2)', () => {
    const { to, times } = running(FLAM, { countIn: true })
    to(5)
    expect(times()).toEqual([2970, 3000, 4970, 5000])
  })

  it('ends after the last bar without the loop (rule P5)', () => {
    const { to, times, clickTimes, run } = running(FOUR, { loop: false })
    to(2.75)
    expect(run.endsAt).toBeUndefined()
    to(6)
    expect(run.endsAt).toBeCloseTo(3)
    expect(times()).toEqual([1000, 1500, 2000, 2500])
    expect(clickTimes()).toEqual([1000, 1500, 2000, 2500])
  })
})

describe('the count-in', () => {
  it('is one bar of clicks before the first stroke (rule P2)', () => {
    const { to, clicks, times, clickTimes } = running(FOUR, { countIn: true })
    to(3.4)
    expect(clickTimes()).toEqual([1000, 1500, 2000, 2500, 3000, 3500])
    expect(clicks.map(({ countsIn }) => countsIn)).toEqual([true, true, true, true, false, false])
    expect(clicks.map(({ level }) => level)).toEqual([2, 1, 1, 1, 2, 1])
    expect(times()).toEqual([3000, 3500])
  })

  it('has every beat, also those that are muted after it, and its accents where they are set (rule P2)', () => {
    const { to, clicks } = running(FOUR, { countIn: true, click: { accents: [0, 2, 0, 1], subdivision: 1 } })
    to(3.4)
    expect(clicks.map(({ level }) => level)).toEqual([1, 2, 1, 1, 0, 2])
  })

  it("has the first played bar's time signature (rules P2 and P7)", () => {
    const eighths = Array.from({ length: 6 }, (): Beat => ({ duration: 8, notes: [{ instrument: 'hihat' }] }))
    const sixEight: Measure = { timeSignature: { beats: 6, unit: 8 }, voices: [eighths] }
    const { to, clicks, times } = running(exercise([FOUR.measures[0], sixEight]), { countIn: true, startBar: 1 })
    to(2.4)
    expect(clicks.filter(({ countsIn }) => countsIn).map(({ time }) => time)).toEqual([1, 1.25, 1.5, 1.75, 2, 2.25])
    expect(times()[0]).toBe(2500)
  })
})

describe('a start bar', () => {
  it('is where it begins and where the loop goes back to (rule P1)', () => {
    const { to, strokes, times } = running(exercise([FOUR.measures[0], bar(quarter('kick'), rest, rest, rest), bar(quarter('crash'), rest, rest, rest)]), { startBar: 1 })
    to(9)
    expect(strokes.map(({ drum }) => drum)).toEqual(['kick', 'crash', 'kick', 'crash', 'kick'])
    expect(times()).toEqual([1000, 3000, 5000, 7000, 9000])
  })
})

describe('a change while it runs', () => {
  it('of the tempo is heard at once, but for what was handed out already, and strokes and clicks stay together (rule P6)', () => {
    const { to, run, times, clickTimes } = running(FOUR)
    to(1.35)
    // The stroke at 1500 is out. From 1550 on a beat lasts a second.
    run.setBpm(60)
    to(4.3)
    expect(times()).toEqual([1000, 1500, 2450, 3450, 4450])
    expect(clickTimes()).toEqual(times())
  })

  it.each([30, 90, 180, 300])('of the tempo to %d plays every stroke once, whenever it comes, and grace notes too (rules P6 and T4)', (bpm) => {
    for (let at = 2.6; at < 3.1; at += 0.025) {
      const { to, run, strokes } = running(FLAM)
      to(at)
      run.setBpm(bpm)
      to(3.5)
      expect(strokes.slice(0, 4).map(({ velocity }) => velocity)).toEqual([54, 90, 54, 90])
      const [grace, main] = strokes.slice(2)
      expect(main.at - grace.at).toBeGreaterThan(0)
    }
  })

  it('of the tempo several times at once counts as the last one (rule P6)', () => {
    const { to, run, times } = running(FOUR)
    to(1.35)
    for (const bpm of [100, 80, 60]) run.setBpm(bpm)
    to(3)
    expect(times()).toEqual([1000, 1500, 2450])
  })

  it('switches the loop off: it ends when the exercise has been played through this time (rule P5)', () => {
    const { to, run, times } = running(FOUR)
    to(3.4)
    expect(run.setLoop(false, 3.4)).toBe(2 * BAR)
    to(9)
    expect(run.endsAt).toBeCloseTo(5)
    expect(times()).toEqual([1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500])
  })

  it('switches the loop on: it goes on without a gap, as long as it has not ended (rule P5)', () => {
    const { to, run, times } = running(FLAM, { loop: false })
    to(2.7)
    run.setLoop(true, 2.7)
    to(4)
    expect(times()).toEqual([970, 1000, 2970, 3000])
    const ended = running(FLAM, { loop: false })
    ended.to(2.9)
    ended.run.setLoop(true, 2.9)
    ended.to(4)
    expect(ended.times()).toEqual([970, 1000])
  })

  it.each([
    ['of which only the grace note was handed out', 2.78, 2.78],
    ['of which the first stroke was handed out', 2.9, 2.9],
    ['which has begun and is not heard yet', 3.1, 2.95],
  ])('switches the loop off right before the next pass, %s: it ends with the one that is heard, and says what to take back (rule P5)', (_what, now, heard) => {
    const { to, run, strokes } = running(FLAM)
    to(now)
    const end = run.setLoop(false, heard)
    expect(end).toBe(BAR)
    to(9)
    expect(run.endsAt).toBeCloseTo(3)
    expect(strokes.filter(({ tick }) => tick < end!).map(({ at }) => Math.round(at * 1000))).toEqual([970, 1000])
    expect(run.placeAt(4)).toMatchObject({ measure: 0, tickInBar: BAR, next: undefined })
  })

  it('leaves the end as it is when another setting changes, however late (rule P5)', () => {
    const { to, run } = running(FOUR)
    to(3.4)
    run.setLoop(false, 3.4)
    to(4)
    expect(run.setLoop(false, 4)).toBeUndefined()
    to(9)
    expect(run.endsAt).toBeCloseTo(5)
  })

  it('moves the start as long as it has not begun (rule P3)', () => {
    const { to, run, times } = running(FOUR, { at: 2 })
    to(1.5)
    run.moveTo(1.9)
    to(1.75)
    run.moveTo(4)
    to(2)
    expect(times()).toEqual([1900])
  })
})

describe('where a run is', () => {
  /** Bar 1 twice, then bar 2. */
  const repeated = exercise([{ ...FOUR.measures[0], repeatStart: true, repeatEnd: 2 }, bar(quarter('kick'), rest, rest, rest)])

  it('goes through the bars as they are played, and back with the loop', () => {
    const { run } = running(repeated)
    const at = (time: number) => {
      const { measure, tickInBar, next, countsIn } = run.placeAt(time)
      return [measure, tickInBar / 3360, next?.measure, countsIn]
    }
    expect(at(1.25)).toEqual([0, 0.5, 0, false])
    expect(at(3.5)).toEqual([0, 1, 1, false])
    expect(at(5)).toEqual([1, 0, 0, false])
    expect(at(7.5)).toEqual([0, 1, 0, false])
  })

  it('stands at the start while it counts in (rule H6)', () => {
    const { run } = running(repeated, { countIn: true, startBar: 1 })
    for (const time of [0, 1, 2.9]) expect(run.placeAt(time)).toMatchObject({ measure: 1, tickInBar: 0, countsIn: true })
    expect(run.placeAt(3.5)).toMatchObject({ measure: 1, tickInBar: 3360, countsIn: false })
  })

  it('has nothing after the last bar without the loop, and stays at its end', () => {
    const { run, to } = running(FOUR, { loop: false })
    to(3)
    expect(run.placeAt(2.5)).toMatchObject({ measure: 0, tickInBar: 3 * 3360, next: undefined })
    expect(run.placeAt(3.5)).toMatchObject({ measure: 0, tickInBar: 4 * 3360 })
  })

  it('is right for a time before a tempo change, which is heard later than it is made (rule P6)', () => {
    const { run, to } = running(FOUR)
    to(1.35)
    run.setBpm(60)
    expect(run.placeAt(1.25).tickInBar).toBeCloseTo(0.5 * 3360)
    // Half a beat at 120 from 1500 to 1550, and then at 60.
    expect(run.placeAt(2.05).tickInBar).toBeCloseTo(1.6 * 3360)
  })
})

describe('the next click, for the metronome to go on from (rule P4)', () => {
  it.each([
    [0.5, 1, 0, 0],
    [1.1, 1.25, 0, 1],
    [1.3, 1.5, 1, 0],
    [2.8, 3, 0, 0],
    [3.1, 3.25, 0, 1],
    [4.9, 5, 0, 0],
  ])('at %d s is at %d', (now, at, beat, sub) => {
    const { run } = running(FOUR, { countIn: true, click: { accents: [2, 1, 1, 1], subdivision: 2 } })
    const next = run.nextClick(now)
    expect(next).toEqual({ at: expect.closeTo(at), beat, sub })
  })
})
