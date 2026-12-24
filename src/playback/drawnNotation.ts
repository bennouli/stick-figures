import { TPQ } from '../exercise/model'
import type { Place } from './run'

/**
 * Where the notation on the screen has its lines, bars and beats, for whatever shows a place in it. It is read
 * from what alphaTab says of its last drawing (rule H2), so nothing has to be known of how an exercise was
 * drawn: whether the feet are on the stems of the hands, how wide the paper is, or where a line of music ends.
 *
 * All of it is in the px of the notation itself, from the top left corner of the element alphaTab draws in.
 * However the paper is scaled, what lies in the same box is scaled with it.
 */

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** The part of alphaTab's `BoundsLookup` that is read here. */
export interface AlphaTabBounds {
  staffSystems: {
    /** Around everything that is drawn of the line of music. */
    visualBounds: Box
    bars: {
      /** Which of the exercise's bars it is, from 0. */
      index: number
      /** From the top line of the staff to the bottom one. */
      lineAlignedBounds: Box
      /** One for each staff. A drum score has one. */
      bars: {
        beats: {
          /** The middle of its note heads. */
          onNotesX: number
          realBounds: Box
          /** `displayStart` counts from the start of the bar as it is written, in alphaTab's ticks. `graceType` is 0 unless it is a grace note. */
          beat: { displayStart: number; graceType: number; isRest: boolean }
        }[]
      }[]
    }[]
  }[]
}

/** A stretch in one direction, in px. */
export interface Span {
  from: number
  to: number
}

export interface DrawnBar {
  /** Which line of music it is on, from 0. */
  line: number
  x: number
  w: number
  /** From somewhat above the staff to somewhat below it: what is on ledger lines is in it. */
  staff: Span
  /** Where the beats of both voices are, each time once, in order. There is always one at the start. */
  beats: { tick: number; x: number }[]
}

/** All of a line of music: what is written there and the playhead on it. */
export interface DrawnLine extends Span {
  staff: Span
}

export interface DrawnNotation {
  /** By their place in the exercise. */
  bars: ReadonlyMap<number, DrawnBar>
  lines: DrawnLine[]
}

/** alphaTab has 960 ticks in a quarter. */
const TICKS = TPQ / 960

type DrawnBeat = AlphaTabBounds['staffSystems'][number]['bars'][number]['bars'][number]['beats'][number]

function beatsOf(drawn: DrawnBeat[], barX: number): DrawnBar['beats'] {
  const byTick = new Map<number, number>()
  // Grace notes are written before the beat they belong to, and have its tick.
  const written = drawn.filter(({ beat }) => beat.graceType === 0)
  // A rest that fills the bar stands in the middle of it, and the bar begins at its start all the same.
  const isEmpty = written.every(({ beat }) => beat.isRest && beat.displayStart === 0)
  for (const { beat, onNotesX, realBounds } of written) {
    const tick = beat.displayStart * TICKS
    if (!byTick.has(tick)) byTick.set(tick, isEmpty ? realBounds.x : onNotesX)
  }
  if (!byTick.has(0)) byTick.set(0, barX)
  return [...byTick].map(([tick, x]) => ({ tick, x })).sort((a, b) => a.tick - b.tick)
}

export function drawnNotation({ staffSystems }: AlphaTabBounds): DrawnNotation {
  const bars = new Map<number, DrawnBar>()
  const lines = staffSystems.map(({ visualBounds, bars: drawn }, line): DrawnLine => {
    for (const { index, lineAlignedBounds: { x, y, w, h }, bars: staves } of drawn) {
      const staff = { from: y - h / 2, to: y + h * 1.5 }
      bars.set(index, { line, x, w, staff, beats: beatsOf(staves[0]?.beats ?? [], x) })
    }
    const ink = { from: visualBounds.y, to: visualBounds.y + visualBounds.h }
    const staff = bars.get(drawn[0]?.index)?.staff ?? ink
    return { from: Math.min(ink.from, staff.from), to: Math.max(ink.to, staff.to), staff }
  })
  return { bars, lines }
}

export interface DrawnPlace {
  bar: DrawnBar
  /** How far to the right the playhead is. */
  x: number
  /** The line of music it is on. */
  playing: DrawnLine
  /**
   * The one to look at after that: the line below, or in the last bar before a jump the line that is jumped to.
   * undefined: there is none.
   */
  after: DrawnLine | undefined
}

/**
 * Where a place of the exercise is in the notation. undefined: its bar is not drawn.
 *
 * The playhead moves evenly from each beat to the next (rule H1), and after the last one of a bar to the first of
 * the bar that is played next. Where that one is on another line of music or further back, it moves to the bar
 * line. With `steps` it stands at each beat until the next one begins (rule H4).
 */
export function placeIn({ bars, lines }: DrawnNotation, { bar: { ticks }, measure, tickInBar, next }: Place, steps = false): DrawnPlace | undefined {
  const bar = bars.get(measure)
  if (!bar) return undefined
  const nextBar = next && bars.get(next.measure)
  const after = lines[nextBar && nextBar.line !== bar.line ? nextBar.line : bar.line + 1]

  const i = bar.beats.findLastIndex(({ tick }) => tick <= tickInBar)
  const from = bar.beats[i]
  const goesOn = nextBar?.line === bar.line && nextBar.x > bar.x
  const to = bar.beats[i + 1] ?? { tick: ticks, x: goesOn ? nextBar.beats[0].x : bar.x + bar.w }
  const way = steps || to.tick <= from.tick ? 0 : (tickInBar - from.tick) / (to.tick - from.tick)
  return { bar, x: from.x + (to.x - from.x) * way, playing: lines[bar.line], after }
}
