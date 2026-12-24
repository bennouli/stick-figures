import type { ClickEvent, MetronomeSettings, StartOptions } from '../audio/metronome'
import { BEGUN_S } from '../audio/bus'
import { AHEAD_S, LATE_S } from '../audio/output'
import { barsBetween, clicksOf, leadOf, LONGEST_LEAD, placeAt, type PlayedBar, secondsOf, type Stroke, strokesBetween, ticksOf, type Timeline } from './timeline'

/**
 * One run of playback, from Play to Stop: what sounds when, and which place of the exercise is heard when. It
 * knows the time only as the numbers it is given, and hands out what is due instead of making a sound itself.
 *
 * A run counts its own ticks. 0 is where the exercise starts, the count-in comes before it, and each time the
 * exercise is played again the ticks just go on. So no durations are added up, and the loop does not drift.
 */

/** Where a run is in the notation. */
export interface Place {
  /** The bar that is played. */
  bar: PlayedBar
  /** Which of the exercise's bars that is, from 0. */
  measure: number
  tickInBar: number
  /** The bar that is played after it, which a repeat or the loop may go back to. undefined: playback ends with this one. */
  next: PlayedBar | undefined
  /** Playback has not begun: it counts in, or waits for the bar line of the click. The place is then where it will begin. */
  countsIn: boolean
}

export interface DueStroke extends Pick<Stroke, 'drum' | 'velocity'> {
  /** When it sounds, on the context's clock. */
  at: number
  /** The tick of the run that it belongs to: for a grace note the one of its beat, which is later than it sounds. */
  tick: number
}

export interface DueClick extends ClickEvent {
  /** It belongs to the count-in, which sounds also when the click is off (rule P2). */
  countsIn: boolean
}

type Subdivided = Pick<MetronomeSettings, 'accents' | 'subdivision'>

interface Options {
  /** Has to have ticks: there is nothing to run through otherwise. */
  timeline: Timeline
  /** When it begins, with the count-in if there is one. At least `LONGEST_LEAD` from now, for the grace notes of the first beat. */
  at: number
  bpm: number
  countIn: boolean
  loop: boolean
  click: Subdivided
  /** Which of the exercise's bars it starts with, and goes back to when it loops (rule P1). */
  startBar?: number
}

/** From this tick on the tempo is `bpm`, and the tick is at this time. */
interface Anchor {
  tick: number
  time: number
  bpm: number
}

/** How long an anchor is kept that no more sound needs: what is heard, and shown, is behind by the latency. */
const KEPT_S = 2

export class Run {
  /** How the metronome divides and accents the bars. */
  click: Subdivided
  private readonly timeline: Timeline
  private readonly firstBar: PlayedBar
  /** How many ticks it takes to play the exercise once, from the first bar of the run. */
  private readonly length: number
  /** The bar of clicks that comes first. Without a count-in it has no ticks. */
  private readonly countIn: PlayedBar
  private anchors: Anchor[]
  /** The tick the run ends before. */
  private end: number
  /** Up to here the strokes were taken from the timeline, each once. */
  private taken = 0
  /** Those that were taken and are not due yet. A grace note is due earlier than its tick says, and by how much depends on the tempo. */
  private waiting: { tick: number; stroke: Stroke }[] = []
  /** Up to here everything but grace notes was handed out. */
  private handed: number

  constructor({ timeline, at, bpm, countIn, loop, click, startBar }: Options) {
    this.timeline = timeline
    this.click = click
    this.firstBar = timeline.bars.find(({ measure, ticks }) => measure === startBar && ticks > 0) ?? timeline.bars[0]
    this.length = timeline.ticks - this.firstBar.start
    const ticks = countIn ? this.firstBar.ticks : 0
    this.countIn = { ...this.firstBar, start: -ticks, ticks }
    this.anchors = [{ tick: -ticks, time: at, bpm }]
    this.handed = -ticks
    this.end = loop ? Infinity : this.length
  }

  /**
   * What has to be handed to the browser now: everything that sounds within the next `AHEAD_S` and was not
   * handed out before, in the order it sounds. What is late by more than `LATE_S` is left out (rule C3).
   */
  due(now: number): { strokes: DueStroke[]; clicks: DueClick[] } {
    const horizon = now + AHEAD_S
    const inTime = ({ at }: { at: number }) => at >= now - LATE_S

    const take = Math.min(this.end, this.tickAt(horizon + LONGEST_LEAD))
    if (take > this.taken) {
      this.waiting.push(...this.strokes(this.taken, take))
      this.taken = take
    }
    const { bpm } = this.anchors.at(-1)!
    const timed = this.waiting.map(({ tick, stroke }) => ({ tick, stroke, at: this.timeOf(tick) - leadOf(stroke, bpm) }))
    this.waiting = timed.filter(({ at }) => at >= horizon)
    const strokes = timed
      .filter((stroke) => stroke.at < horizon && inTime(stroke))
      .sort((a, b) => a.at - b.at)
      .map(({ stroke: { drum, velocity }, tick, at }) => ({ drum, velocity, at, tick }))

    const hand = Math.min(this.end, this.tickAt(horizon))
    const clicks: DueClick[] = []
    if (hand > this.handed) {
      for (const { tick, beat, sub, level } of this.clicks(this.handed, hand)) {
        const at = this.timeOf(tick)
        const countsIn = tick < 0
        // To count in, every beat has to be heard, also one that is muted in the metronome (rule P2).
        if (inTime({ at })) clicks.push({ time: at, beat, sub, bar: 0, level: countsIn && level === 0 ? 1 : level, countsIn })
      }
      this.handed = hand
    }

    while (this.anchors.length > 1 && this.anchors[1].time < now - KEPT_S) this.anchors.shift()
    return { strokes, clicks }
  }

  /** When the run ends, once everything up to there was handed out. From then on it cannot go on any more. */
  get endsAt(): number | undefined {
    return this.handed >= this.end ? this.timeOf(this.end) : undefined
  }

  /** Another tempo, from the first tick on that was not handed out yet (rule P6). */
  setBpm(bpm: number): void {
    const last = this.anchors.at(-1)!
    if (last.bpm === bpm) return
    const anchor = { tick: this.handed, time: this.timeOf(this.handed), bpm }
    if (last.tick === this.handed) this.anchors.pop()
    this.anchors.push(anchor)
  }

  /**
   * Whether the exercise is played again when it is over. Without that the run ends when the pass that is heard now, at
   * `heard`, has been played through. Some of the next one may have been handed out by then. It has to be taken back:
   * everything from the tick on that this gives, which is the end.
   */
  setLoop(loop: boolean, heard: number): number | undefined {
    if (this.endsAt !== undefined || loop === (this.end === Infinity)) return undefined
    if (loop) {
      this.end = Infinity
      return undefined
    }
    this.end = this.length * (Math.max(0, Math.floor(this.tickAt(heard) / this.length)) + 1)
    this.waiting = this.waiting.filter(({ tick }) => tick < this.end)
    this.taken = Math.min(this.taken, this.end)
    this.handed = Math.min(this.handed, this.end)
    return this.end
  }

  /** Begins at another time, as long as it has not begun. */
  moveTo(at: number): void {
    if (this.handed > this.countIn.start) return
    this.anchors = [{ ...this.anchors.at(-1)!, time: at }]
  }

  /** Where the run is at a time on the context's clock: for what is shown, the time that is heard. */
  placeAt(time: number): Place {
    const tick = this.tickAt(time)
    if (tick < 0) return { bar: this.firstBar, measure: this.firstBar.measure, tickInBar: 0, next: this.barAfter(this.firstBar, 0), countsIn: true }
    const pass = Math.min(Math.floor(tick / this.length), this.end / this.length - 1)
    const place = placeAt(this.timeline, this.firstBar.start + tick - pass * this.length)!
    return { ...place, next: this.barAfter(place.bar, pass), countsIn: false }
  }

  /** The first click after a time, for whoever goes on with the clicks from there. One that begins at that very time has been heard. */
  nextClick(time: number): Required<Pick<StartOptions, 'at' | 'beat' | 'sub'>> {
    const tick = this.tickAt(time + BEGUN_S)
    if (tick < this.countIn.start) return { at: this.timeOf(this.countIn.start), beat: 0, sub: 0 }
    const { bar, shift } = this.barAt(tick)
    const next = this.clicksIn(bar, shift).find((click) => click.tick > tick)
    // After the last click of a bar comes the first of another one.
    return next ? { at: this.timeOf(next.tick), beat: next.beat, sub: next.sub } : { at: this.timeOf(bar.start + bar.ticks + shift), beat: 0, sub: 0 }
  }

  private timeOf(tick: number): number {
    const anchor = this.anchors.findLast((each) => each.tick <= tick) ?? this.anchors[0]
    return anchor.time + secondsOf(tick - anchor.tick, anchor.bpm)
  }

  private tickAt(time: number): number {
    const anchor = this.anchors.findLast((each) => each.time <= time) ?? this.anchors[0]
    return anchor.tick + ticksOf(time - anchor.time, anchor.bpm)
  }

  /**
   * A stretch of the run, cut where the exercise starts again. `from` and `to` are ticks of the timeline;
   * with `shift` added they are the run's.
   */
  private stretches(from: number, to: number): { from: number; to: number; shift: number }[] {
    const stretches = []
    for (let pass = Math.max(0, Math.floor(from / this.length)); pass * this.length < to; pass++) {
      const starts = pass * this.length
      const shift = starts - this.firstBar.start
      stretches.push({ from: Math.max(from, starts) - shift, to: Math.min(to, starts + this.length) - shift, shift })
    }
    return stretches
  }

  private strokes(from: number, to: number) {
    return this.stretches(from, to).flatMap((stretch) => strokesBetween(this.timeline, stretch.from, stretch.to).map((stroke) => ({ tick: stroke.tick + stretch.shift, stroke })))
  }

  private clicks(from: number, to: number) {
    const played = this.stretches(from, to).flatMap((stretch) => barsBetween(this.timeline, stretch.from, stretch.to).flatMap((bar) => this.clicksIn(bar, stretch.shift)))
    return [...(from < 0 ? this.clicksIn(this.countIn, 0) : []), ...played].filter(({ tick }) => tick >= from && tick < to)
  }

  /** The clicks of a bar, each with its place in the bar. */
  private clicksIn(bar: PlayedBar, shift: number) {
    const { subdivision } = this.click
    return clicksOf([bar], this.click).map(({ tick, level }, i) => ({ tick: tick + shift, level, beat: Math.floor(i / subdivision), sub: i % subdivision }))
  }

  /** The bar that is played at a tick of the run. */
  private barAt(tick: number): { bar: PlayedBar; shift: number } {
    if (tick < 0) return { bar: this.countIn, shift: 0 }
    const shift = Math.floor(tick / this.length) * this.length - this.firstBar.start
    return { bar: placeAt(this.timeline, tick - shift)!.bar, shift }
  }

  private barAfter({ start, ticks }: PlayedBar, pass: number): PlayedBar | undefined {
    const [next] = barsBetween(this.timeline, start + ticks, start + ticks + 1)
    return next ?? ((pass + 1) * this.length < this.end ? this.firstBar : undefined)
  }
}
