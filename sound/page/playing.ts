import { type Bus, openBus } from '@/audio/bus'
import { click as makeClick } from '@/audio/click'
import { defaultSettings } from '@/audio/metronome'
import { masterOf, type Sound } from '@/audio/output'
import type { Exercise, Instrument } from '@/exercise/model'
import { type Drums, openDrums } from '@/playback/drums'
import { type DueClick, type DueStroke, Run } from '@/playback/run'
import { timeline } from '@/playback/timeline'
import type { SoundSet } from '@/sounds/model'

/** The browser renders sound in blocks of so many frames, and its clock moves by whole ones. */
const BLOCK = 128
/** The app hands on what is due every 25 ms (rule C3). */
const TICK_S = 0.025

/**
 * Records what `play` makes sound, as fast as the browser can. It gets a `Sound` as the app opens one, and gives
 * back what is to be done on every tick, with the time on the context's clock. All ticks are done before the
 * recording starts, so the clock that the app's modules see is moved here.
 */
export async function record(seconds: number, rate: number, play: (sound: Sound) => ((now: number) => void) | void): Promise<AudioBuffer> {
  const offline = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate)
  let now = 0
  const ctx = new Proxy(offline, {
    get(target, key) {
      if (key === 'currentTime') return now
      const value: unknown = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  }) as unknown as AudioContext
  const tick = play({ ctx, master: masterOf(offline) })
  for (let count = 0; tick && now < seconds; count++) {
    now = (Math.floor((count * TICK_S * rate) / BLOCK) * BLOCK) / rate
    tick(now)
  }
  return offline.startRendering()
}

export interface Played {
  exercise: Exercise
  set: SoundSet
  samples: ReadonlyMap<string, AudioBuffer>
  bpm: number
  /** When the run begins, with the count-in if it has one. */
  at?: number
  countIn?: boolean
  loop?: boolean
  /** Whether the click is on, and how loud. The clicks of the count-in are heard in any case. */
  click?: boolean
  clickVolume?: number
  volume?: number
}

/** A run and what it sounds through. */
export interface Playthrough {
  run: Run
  drums: Drums
  /** What the run has handed out until now. */
  strokes: DueStroke[]
  clicks: DueClick[]
  tick: (now: number) => void
  /** As the Stop button does it: nothing is handed out any more, and what was is silenced. */
  stop: () => void
}

/** Plays an exercise as `Playback` does, from the run to the drums and the click, without its loading and its buttons. */
export function playThrough(sound: Sound, { exercise, set, samples, bpm, at = 0.1, countIn = false, loop = false, click = false, clickVolume = 0.8, volume = 1 }: Played): Playthrough {
  const run = new Run({ timeline: timeline(exercise), at, bpm, countIn, loop, click: defaultSettings })
  const drums = openDrums(sound, set, samples, volume)
  const bus: Bus = openBus(sound, clickVolume)
  const [strokes, clicks]: [DueStroke[], DueClick[]] = [[], []]
  let stopped = false
  return {
    run,
    drums,
    strokes,
    clicks,
    tick(now) {
      if (stopped) return
      const due = run.due(now)
      for (const { at, ...stroke } of due.strokes) drums.strike(stroke, at)
      for (const each of due.clicks) if (click || each.countsIn) makeClick(bus, each.time, each.level, defaultSettings.subdivisionVolume)
      strokes.push(...due.strokes)
      clicks.push(...due.clicks)
    },
    stop() {
      stopped = true
      drums.silence()
      bus.silence()
    },
  }
}

/** Single strokes, each at its time, without an exercise. */
export function strike(sound: Sound, set: SoundSet, samples: ReadonlyMap<string, AudioBuffer>, strokes: [drum: Instrument, at: number, velocity?: number][]): Drums {
  const drums = openDrums(sound, set, samples, 1)
  for (const [drum, at, velocity = 127] of strokes) drums.strike({ drum, velocity }, at)
  return drums
}
