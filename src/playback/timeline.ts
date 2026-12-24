/**
 * An exercise as playback needs it: which bars are played in which order, what is hit when and how hard, and
 * where the clicks are. Everything is counted in ticks, `TPQ` per quarter. Nothing here knows about sound or
 * drawing, and only the functions that are given a tempo know about time.
 */

import type { ClickEvent, MetronomeSettings } from '../audio/metronome'
import { type Beat, beatTicks, type Dynamic, type Exercise, type Instrument, isWritable, KIT, mainNote, measureTicks, type Note, type TimeSignature, timeSignatures, TPQ, tupletIn } from '../exercise/model'

/** One sounding hit. A note can have several: a flam, a roll. */
export interface Stroke {
  /** The beat the stroke is on. A grace note has the tick of the beat it comes before. */
  tick: number
  /** For a grace note, how many seconds before its tick it sounds when there is room (see `leadOf`), else 0. */
  before: number
  /** For a grace note, how many ticks the distance from one stroke to the next can take, else 0. */
  room: number
  drum: Instrument
  /** 1 to 127 */
  velocity: number
}

/** One time that a bar is played. */
export interface PlayedBar {
  /** Which of the exercise's bars it is, from 0. */
  measure: number
  /** The tick it starts at. */
  start: number
  ticks: number
  signature: TimeSignature
}

export interface Timeline {
  /** In playing order, repeats written out. */
  bars: PlayedBar[]
  /** How long it is. 0 when there is nothing to play: do not loop it. */
  ticks: number
  /** The drums that are hit. */
  drums: Instrument[]
  /** What is hit in each bar of the exercise, once however often it is played. `strokesBetween` makes the strokes of it. */
  written: WrittenBar[]
}

export interface Parts {
  hands: boolean
  feet: boolean
}

/** A stroke within its bar. */
interface WrittenStroke {
  /** From the start of the bar. */
  tick: number
  /** Its place among the grace notes, counted back from the beat: 1 is the last one before it. 0 is no grace note. */
  grace: number
  /** How many grace notes the beat has. */
  graces: number
  drum: Instrument
  velocity: number
  /** Ticks since the last stroke of the same part (hands or feet) in the bar, when there is one. */
  since?: number
}

interface WrittenBar {
  strokes: WrittenStroke[]
  /** The tick of the last stroke of the hands and of the feet, when they have one. It counts also for a part that is left out. */
  last: [number | undefined, number | undefined]
}

/**
 * The most bars that are written out; the timeline ends after them, whatever is still to come. Only a repeat of
 * more than a hundred bars with the most plays there can be, or repeats within repeats, ask for more. Nobody
 * plays that long, and written out without an end it could be more than fits in memory.
 */
export const MOST_BARS = 100_000

// ---------------------------------------------------------------------------
// Order of the bars

/** For each bar with a repeat end, the bar it goes back to. */
function repeatStarts({ measures }: Exercise): Map<number, number> {
  const starts = new Map<number, number>()
  const open: number[] = []
  let afterLastClosed = 0
  measures.forEach((m, i) => {
    if (m.repeatStart) open.push(i)
    if (!m.repeatEnd) return
    starts.set(i, open.pop() ?? afterLastClosed)
    afterLastClosed = i + 1
  })
  return starts
}

/** What a time signature gives a bar. One that no bar can have gives it none, so whatever fills a bar comes to an end. */
function barTicks(signature: TimeSignature): number {
  const ticks = measureTicks(signature)
  return ticks > 0 && isWritable(ticks) ? ticks : 0
}

function playedBars(ex: Exercise): PlayedBar[] {
  const signatures = timeSignatures(ex)
  const starts = repeatStarts(ex)
  /** How often each repeat has been played since it was last begun. */
  const plays = new Map<number, number>()
  const bars: PlayedBar[] = []
  let start = 0
  let measure = 0
  while (measure < ex.measures.length && bars.length < MOST_BARS) {
    const signature = signatures[measure]
    const ticks = barTicks(signature)
    bars.push({ measure, start, ticks, signature })
    start += ticks

    const played = (plays.get(measure) ?? 0) + 1
    const again = played < (ex.measures[measure].repeatEnd ?? 1)
    // A repeat within another one begins anew on each pass of the outer one.
    plays.set(measure, again ? played : 0)
    measure = again ? starts.get(measure)! : measure + 1
  }
  return bars
}

// ---------------------------------------------------------------------------
// Strokes of a bar

/**
 * How a dynamic scales a velocity. The steps above mf are small: a normal note is already at 90 of 127, and an
 * accent has to stay louder than it in fff too.
 */
const LOUDNESS: Record<Dynamic, number> = { ppp: 0.3, pp: 0.45, p: 0.6, mp: 0.8, mf: 1, f: 1.1, ff: 1.2, fff: 1.3 }

/** How loud a grace note is beside the main note. */
const GRACE_LOUDNESS = 0.6

const TREMOLO_TICKS = { 1: TPQ / 2, 2: TPQ / 4, 3: TPQ / 8 } as const

const within = (velocity: number) => Math.min(127, Math.max(1, Math.round(velocity)))

function velocityOf(note: Note, dynamic: Dynamic): number {
  // The editor writes a ghost note or an accent, never both. If both are there, the note is a quiet one.
  const plain = note.ghost ? 40 : note.accent === 'marcato' ? 127 : note.accent === 'accent' ? 115 : 90
  return within(plain * LOUDNESS[dynamic])
}

/** The ticks after the start of the beat at which a roll hits: strokes as written, a tuplet's in the time of the tuplet. A beat shorter than one has one. */
function rollOf(beat: Beat): number[] {
  if (!beat.tremolo) return [0]
  const step = TREMOLO_TICKS[beat.tremolo] * (beat.tuplet ? tupletIn(beat.tuplet) / beat.tuplet.n : 1)
  return Array.from({ length: Math.max(1, Math.ceil((beatTicks(beat) - 0.5) / step)) }, (_, i) => i * step)
}

/** The strokes of a beat that starts at `at`, also those beyond the bar line. */
function beatStrokes(beat: Beat, at: number, dynamic: Dynamic): WrittenStroke[] {
  if (!beat.notes.length) return []
  const strokes: WrittenStroke[] = []
  // Whole ticks, so that what is written at the same time in both voices has the same tick after a tuplet too.
  const hit = (offset: number, drum: Instrument, velocity: number, grace = 0) => strokes.push({ tick: Math.round(at + offset), grace, graces: beat.grace ?? 0, drum, velocity })

  const graces = beat.grace ?? 0
  if (graces) {
    const main = mainNote(beat)
    const drum = beat.graceInstrument ?? main.instrument
    const velocity = velocityOf(beat.notes.find((n) => n.instrument === drum) ?? main, dynamic)
    for (let grace = graces; grace > 0; grace--) hit(0, drum, within(velocity * GRACE_LOUDNESS), grace)
  }

  const roll = rollOf(beat)
  for (const note of beat.notes) {
    for (const offset of KIT[note.instrument].voice === 0 ? roll : [0]) hit(offset, note.instrument, velocityOf(note, dynamic))
  }
  return strokes
}

/** A drum that is hit twice at once is one stroke, as loud as the louder one. */
function withoutDoubles(strokes: WrittenStroke[]): WrittenStroke[] {
  const byPlace = new Map<string, WrittenStroke>()
  for (const stroke of strokes) {
    const place = `${stroke.tick} ${stroke.grace} ${stroke.drum}`
    const other = byPlace.get(place)
    if (!other || other.velocity < stroke.velocity) byPlace.set(place, stroke)
  }
  return [...byPlace.values()]
}

/** What is hit in each bar as it is written. A dynamic goes on into the next bar, whichever bar is played next. */
function writtenBars(ex: Exercise, parts: Parts): WrittenBar[] {
  const signatures = timeSignatures(ex)
  const dynamics: [Dynamic, Dynamic] = ['mf', 'mf']

  return ex.measures.map(({ voices }, measure) => {
    const ticks = barTicks(signatures[measure])
    const all = voices.flatMap((beats, voice) => {
      let at = 0
      return beats.flatMap((beat) => {
        dynamics[voice] = beat.dynamic ?? dynamics[voice]
        const strokes = beatStrokes(beat, at, dynamics[voice])
        at += beatTicks(beat)
        return strokes
      })
    })
    const strokes = withoutDoubles(all.filter(({ tick }) => tick >= 0 && tick < ticks)).toSorted((a, b) => a.tick - b.tick || b.grace - a.grace)

    const last: WrittenBar['last'] = [undefined, undefined]
    /** The last stroke of each part that is before the tick the loop is at. */
    const previous: WrittenBar['last'] = [undefined, undefined]
    for (const stroke of strokes) {
      const { voice } = KIT[stroke.drum]
      if (last[voice] !== stroke.tick) previous[voice] = last[voice]
      last[voice] = stroke.tick
      const before = previous[voice]
      if (before !== undefined) stroke.since = stroke.tick - before
    }
    // Left out only now, so that what is left sounds at the same time as with everything.
    return { strokes: strokes.filter(({ drum }) => (KIT[drum].voice === 0 ? parts.hands : parts.feet)), last }
  })
}

// ---------------------------------------------------------------------------
// The timeline

export function timeline(ex: Exercise, parts: Parts = { hands: true, feet: true }): Timeline {
  const bars = playedBars(ex)
  const written = writtenBars(ex, parts)
  const end = bars.at(-1)
  return {
    bars,
    ticks: end ? end.start + end.ticks : 0,
    drums: [...new Set(written.flatMap(({ strokes }) => strokes.map(({ drum }) => drum)))],
    written,
  }
}

/** The index of the bar that is played at a tick: the first one before the start, the last one after the end. */
function barIndexAt({ bars }: Timeline, tick: number): number {
  let low = 0
  let high = bars.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (bars[middle].start <= tick) low = middle
    else high = middle - 1
  }
  return low
}

/** The bars that are played, in whole or in part, from one tick until before another. */
export function barsBetween(t: Timeline, from: number, to: number): PlayedBar[] {
  const bars: PlayedBar[] = []
  for (let i = barIndexAt(t, from); i < t.bars.length && t.bars[i].start < to; i++) if (t.bars[i].start + t.bars[i].ticks > from) bars.push(t.bars[i])
  return bars
}

/** Seconds from one grace note to the next, and from the last one to the beat. */
const GRACE_DISTANCE = 0.03

/**
 * The most seconds that a stroke sounds before its tick. Whoever schedules strokes has to ask for them this much
 * earlier than they are due.
 */
export const LONGEST_LEAD = 3 * GRACE_DISTANCE

/**
 * The ticks without a stroke of the same part before a bar, over as many bars as it takes. The last bar comes
 * before the first, as it does when the exercise loops. A quarter is enough to know: at the fastest tempo it is
 * longer than three grace notes need.
 */
function silenceBefore({ bars, written }: Timeline, index: number, voice: 0 | 1): number {
  let silence = 0
  for (let back = 1; back <= bars.length && silence < TPQ; back++) {
    const bar = bars[(index - back + bars.length) % bars.length]
    const last = written[bar.measure].last[voice]
    if (last !== undefined) return silence + bar.ticks - last
    silence += bar.ticks
  }
  return silence
}

/**
 * The strokes from one tick until before another, sorted by tick, the grace notes of a beat before the beat.
 * They are made when they are asked for: a repeat that is played a thousand times would be a million of them.
 */
export function strokesBetween(t: Timeline, from: number, to: number): Stroke[] {
  const strokes: Stroke[] = []
  for (let i = barIndexAt(t, from); i < t.bars.length && t.bars[i].start < to; i++) {
    const bar = t.bars[i]
    for (const { tick: tickInBar, grace, graces, drum, velocity, since } of t.written[bar.measure].strokes) {
      const tick = bar.start + tickInBar
      if (tick < from || tick >= to) continue
      const silence = grace === 0 ? 0 : (since ?? tickInBar + silenceBefore(t, i, KIT[drum].voice))
      strokes.push({ tick, before: grace * GRACE_DISTANCE, room: silence / (graces + 1), drum, velocity })
    }
  }
  return strokes
}

/** Where a tick is in the notation. Before the start it is the start, after the end the end. An exercise without bars has no place. */
export function placeAt(t: Timeline, tick: number): { bar: PlayedBar; measure: number; tickInBar: number } | undefined {
  if (!t.bars.length) return undefined
  const bar = t.bars[barIndexAt(t, tick)]
  return { bar, measure: bar.measure, tickInBar: Math.min(bar.ticks, Math.max(0, tick - bar.start)) }
}

// ---------------------------------------------------------------------------
// Clicks

export interface Click {
  tick: number
  /** As the metronome has it. A muted beat is there with a 0. */
  level: ClickEvent['level']
}

/** The clicks of some bars: those of a timeline, a part of them, or one bar to count in with. */
export function clicksOf(bars: PlayedBar[], { accents, subdivision }: Pick<MetronomeSettings, 'accents' | 'subdivision'>): Click[] {
  return bars.flatMap(({ start, ticks, signature }) => {
    const beatLength = (TPQ * 4) / signature.unit
    const clicks: Click[] = []
    for (let beat = 0; beat * beatLength < ticks; beat++) {
      const level = accents.length === signature.beats ? accents[beat] : beat === 0 ? 2 : 1
      for (let sub = 0; sub < subdivision; sub++) clicks.push({ tick: start + beat * beatLength + Math.round((sub * beatLength) / subdivision), level: sub === 0 ? level : 'sub' })
    }
    return clicks
  })
}

// ---------------------------------------------------------------------------
// Time

/** How long some ticks last at a tempo in quarter notes per minute. */
export const secondsOf = (ticks: number, bpm: number): number => (ticks / TPQ) * (60 / bpm)

/** How many ticks go by in some seconds at a tempo in quarter notes per minute. */
export const ticksOf = (seconds: number, bpm: number): number => (seconds / 60) * bpm * TPQ

/**
 * How many seconds before its tick a stroke sounds: 0 unless it is a grace note. Grace notes keep their
 * distance at every tempo, and share the room evenly where the stroke before them is too near for that.
 */
export function leadOf({ before, room }: Stroke, bpm: number): number {
  return before * Math.min(1, secondsOf(room, bpm) / GRACE_DISTANCE)
}
