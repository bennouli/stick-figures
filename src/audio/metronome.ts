import type { TimeSignature } from '../exercise/model'
import { type Bus, openBus } from './bus'
import { click } from './click'
import { AHEAD_S, LATE_S, onTick, openSound, type Sound } from './output'

/**
 * Metronome engine: decides which click comes when, and hands each one to the browser shortly before it is
 * due (see `output.ts`).
 */

export type AccentLevel = 0 | 1 | 2 // 0 = muted, 1 = normal, 2 = accent
export type ClickLevel = AccentLevel | 'sub'

export interface MetronomeSettings {
  bpm: number
  /** Beats per bar (numerator). */
  beats: number
  /** Clicks per beat: 1 = quarters, 2 = eighths, 3 = triplets, 4 = sixteenths. */
  subdivision: number
  /** One entry per beat. */
  accents: AccentLevel[]
  /** 0..1 */
  volume: number
  /** Volume of subdivision clicks relative to the main beat, 0..1 */
  subdivisionVolume: number
}

/** What the metronome clicks at: the user's settings, or what a page with notation makes of them. */
export interface PlayedSettings extends MetronomeSettings {
  /**
   * The note value of a beat, as in a time signature. With it the tempo counts quarter notes, so an eighth
   * in 6/8 lasts half as long as a quarter. Without it a beat is a beat, whatever its value (rule P7).
   */
  unit?: TimeSignature['unit']
}

export interface ClickEvent {
  /** AudioContext time the click is heard at the output (before device latency). */
  time: number
  beat: number
  sub: number
  bar: number
  level: ClickLevel
}

export const MIN_BPM = 20
export const MAX_BPM = 300

/** From pressing Start to the first click. */
const START_IN_S = 0.05

export const defaultSettings: MetronomeSettings = {
  bpm: 90,
  beats: 4,
  subdivision: 1,
  accents: [2, 1, 1, 1],
  volume: 0.8,
  subdivisionVolume: 0.5,
}

export function clampBpm(bpm: number): number {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)))
}

export interface StartOptions {
  /** When the first click is, on the context's clock. One that has passed keeps the time: what is late is left out. */
  at?: number
  /** Which beat of the bar the first click is, from 0. */
  beat?: number
  /** Which click of that beat it is, from 0. */
  sub?: number
  /** Whether it keeps the time in silence at first: see `mute`. */
  muted?: boolean
}

export class Metronome {
  private settings: PlayedSettings
  /** What the last start was given to click with. */
  private sound: Sound | null = null
  /** What its clicks go through. */
  private bus: Bus | null = null
  /** Stops the ticks. There while the metronome clicks. */
  private stopTicks: (() => void) | null = null
  private nextTime = 0
  private beat = 0
  private sub = 0
  private bar = 0
  /** Whether it stops at the next bar line. */
  private endsAtBar = false
  /** Whether it keeps the time without a sound. */
  private muted = false
  /** Goes up with every start and stop, so a start that had to wait knows whether another one came after it. */
  private turn = 0
  /** Recently scheduled clicks, used by the UI and later by timing analysis. */
  private queue: ClickEvent[] = []

  constructor(settings: PlayedSettings) {
    this.settings = settings
  }

  get isRunning(): boolean {
    return this.stopTicks !== null
  }

  update(settings: PlayedSettings): void {
    this.settings = settings
    if (this.bus && this.isRunning) this.bus.input.gain.value = settings.volume
    if (this.beat >= settings.beats) this.beat = 0
    if (this.sub >= settings.subdivision) this.sub = 0
  }

  /**
   * Must be called from a user gesture (iOS/Safari autoplay rules). The browser may take a moment to open
   * the sound. A stop in that time cancels the start, and another start takes its place. Says whether the
   * metronome clicks because of this call. Fails when the sound cannot be opened, unless nobody waits for that any more.
   */
  async start({ at, beat = 0, sub = 0, muted = false }: StartOptions = {}): Promise<boolean> {
    if (this.isRunning) return false
    const turn = ++this.turn
    let sound: Sound
    try {
      sound = await openSound()
    } catch (reason) {
      if (turn !== this.turn) return false
      throw reason
    }
    if (turn !== this.turn) return false

    this.beat = beat % this.settings.beats
    this.sub = sub % this.settings.subdivision
    this.bar = 0
    this.endsAtBar = false
    this.muted = muted
    this.queue = []
    this.nextTime = at ?? sound.ctx.currentTime + START_IN_S
    this.sound = sound
    this.bus = openBus(sound, this.settings.volume)
    this.stopTicks = onTick(() => this.schedule())
    this.schedule()
    return true
  }

  /** Silent at once: the clicks that were handed to the browser already are cut off. */
  stop(): void {
    this.turn++
    this.end()
    this.bus?.silence()
    this.bus = null
    this.queue = []
  }

  /**
   * Keeps the time in silence, so that it can click again in time, and `nextBarTime` stays as it is. The clicks that
   * were handed to the browser already are cut off. false: clicks again, from the next click on that is still to come.
   */
  mute(muted = true): void {
    if (!this.bus || muted === this.muted) return
    this.muted = muted
    const { bus } = this
    if (!muted) {
      // Its time was kept already, up to `AHEAD_S` from now.
      for (const { time, level } of this.queue) if (time > bus.ctx.currentTime) click(bus, time, level, this.settings.subdivisionVolume)
      return
    }
    this.bus = openBus(this.sound!, this.settings.volume)
    bus.silence()
  }

  /**
   * Clicks on up to the next bar line and then stops, so that something else can go on from there without a
   * gap. `nextBarTime` says when that is, and says another time once the tempo changes. false: clicks on after all.
   */
  endAtBar(ends = true): void {
    this.endsAtBar = ends
  }

  /**
   * When the next bar begins, on the context's clock: the first bar line whose click has not been handed to
   * the browser yet, which is at least `AHEAD_S` away. Nothing while the metronome does not click.
   */
  nextBarTime(): number | undefined {
    if (!this.isRunning) return undefined
    this.schedule()
    const { beats, subdivision } = this.settings
    const gone = this.beat * subdivision + this.sub
    return this.nextTime + (gone === 0 ? 0 : beats * subdivision - gone) * this.clickLength
  }

  /** Returns and removes all clicks whose time has passed. */
  drainDue(now: number): ClickEvent[] {
    const due: ClickEvent[] = []
    while (this.queue.length && this.queue[0].time <= now) due.push(this.queue.shift()!)
    return due
  }

  /** Seconds from one click to the next. */
  private get clickLength(): number {
    const { bpm, subdivision, unit = 4 } = this.settings
    return ((60 / bpm) * (4 / unit)) / subdivision
  }

  private end(): void {
    this.stopTicks?.()
    this.stopTicks = null
  }

  private schedule(): void {
    if (!this.isRunning) return
    const now = this.bus!.ctx.currentTime
    while (this.nextTime < now + AHEAD_S) {
      if (this.endsAtBar && this.beat === 0 && this.sub === 0) return this.end()
      if (now - this.nextTime <= LATE_S) this.scheduleClick()
      this.advance()
    }
  }

  private scheduleClick(): void {
    const { accents, subdivisionVolume } = this.settings
    const level: ClickLevel = this.sub === 0 ? (accents[this.beat] ?? 1) : 'sub'
    this.queue.push({ time: this.nextTime, beat: this.beat, sub: this.sub, bar: this.bar, level })
    if (!this.muted) click(this.bus!, this.nextTime, level, subdivisionVolume)
  }

  private advance(): void {
    const { beats, subdivision } = this.settings
    this.nextTime += this.clickLength
    this.sub++
    if (this.sub >= subdivision) {
      this.sub = 0
      this.beat++
      if (this.beat >= beats) {
        this.beat = 0
        this.bar++
      }
    }
  }
}
