/** The sheet surface's decisions about positions, as pure functions over rendered bounds. */
import { type Exercise, TPQ } from '../exercise/model'
import { fill, voiceOf } from './sheet'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Point {
  x: number
  y: number
}

/** Max pointer travel in px for a press to count as a tap. */
const TAP_SLOP = 10
/** Taps below this share of a two-voice bar's staff height pick the feet. */
const FEET_FROM = 0.62
/** Room kept around the cursor beat when scrolling it into view. */
const SCROLL_PAD = 24
/** The sticky info line covers the bottom of the sheet. */
const INFO_LINE = 36
/** Sheet padding plus the info line, in px. */
const SHEET_CHROME = 48

/** A click counts as a tap unless the press before it travelled; a scroll or drag never selects. */
export const isTap = (press: Point | null, release: Point) => !press || Math.hypot(release.x - press.x, release.y - press.y) <= TAP_SLOP

export const pickVoice = (y: number, staff: Rect, twoVoices: boolean): 0 | 1 => (twoVoices && y > staff.y + staff.h * FEET_FROM ? 1 : 0)

/** Index of the beat whose centre is nearest to x. */
export function nearestBeat(x: number, beats: (Rect | undefined)[]): number {
  let best = 0
  let bestDist = Infinity
  beats.forEach((r, i) => {
    if (!r) return
    const d = Math.abs(r.x + r.w / 2 - x)
    if (d < bestDist) {
      bestDist = d
      best = i
    }
  })
  return best
}

export interface BarMark {
  measure: number
  voice: 0 | 1
  kind: 'over' | 'under'
  label: string
}

const quarters = (ticks: number) => {
  const q = ticks / TPQ
  return `${Number.isInteger(q) ? q : q.toFixed(2)} quarter${q === 1 ? '' : 's'}`
}

/** Every voice whose length differs from its bar: red when too long, yellow when short. */
export function barMarks(ex: Exercise): BarMark[] {
  const marks: BarMark[] = []
  ex.measures.forEach((m, measure) => {
    for (const voice of [0, 1] as const) {
      if (voice === 1 && voiceOf(m, 1).length === 0) continue
      const { used, total } = fill(ex, measure, voice)
      if (Math.abs(used - total) < 0.5) continue
      const over = used > total
      marks.push({ measure, voice, kind: over ? 'over' : 'under', label: `${quarters(Math.abs(used - total))} ${over ? 'too long' : 'missing'}` })
    }
  })
  return marks
}

/** "Bar n/total", and how many bars have the wrong length when any do. */
export function infoLine(ex: Exercise, measure: number): { bar: string; problem: string | null } {
  const bad = new Set(barMarks(ex).map((m) => m.measure)).size
  return {
    bar: `Bar ${measure + 1}/${ex.measures.length}`,
    problem: bad ? `${bad} ${bad === 1 ? 'bar' : 'bars'} with wrong length` : null,
  }
}

/** Where to scroll so the beat is visible and clear of the info line, or null when it already is. */
export function scrollTarget(beat: Pick<Rect, 'y' | 'h'>, view: { scrollTop: number; clientHeight: number }): number | null {
  const bottom = beat.y + beat.h + SCROLL_PAD + INFO_LINE
  if (beat.y < view.scrollTop + SCROLL_PAD) return Math.max(0, beat.y - SCROLL_PAD)
  if (bottom > view.scrollTop + view.clientHeight) return bottom - view.clientHeight
  return null
}

/** Room for two systems (lines of bars) plus padding and the info line; undefined before a render. */
export function minSheetHeight(systems: Pick<Rect, 'y' | 'h'>[]): number | undefined {
  const [one, two] = systems
  if (!one) return undefined
  const bottom = two ? two.y + two.h : one.y + one.h * 2 + one.y
  return Math.ceil(bottom) + SHEET_CHROME
}
