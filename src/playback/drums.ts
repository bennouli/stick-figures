import type { Instrument } from '@/exercise/model'
import { startChoosing } from '@/sounds/choose'
import type { SoundSet } from '@/sounds/model'
import { BEGUN_S, openBus } from '../audio/bus'
import type { Sound } from '../audio/output'
import type { Stroke } from './timeline'

/** Drums run 6 dB below full level, so that several at once do not reach the bend of the master (rule C2). */
const DRUMS_LEVEL = 10 ** (-6 / 20)

/** How fast a choked sound fades out (rule S3), and one that has to make room for another (rule S4). */
const CHOKE_S = 0.02
const MAKE_ROOM_S = 0.03

/** How many sounds of one drum sound together at most, and how many of all (rule S4). */
const MOST_OF_A_DRUM = 8
const MOST = 64

/** Which drums a stroke stops, by how they are written, whatever sound set plays them (rule S3). */
const STOPS: Partial<Record<Instrument, Instrument[]>> = {
  hihat: ['hihatOpen', 'hihatHalf'],
  hihatPedal: ['hihatOpen', 'hihatHalf'],
  hihatHalf: ['hihatOpen', 'hihatHalf'],
  hihatOpen: ['hihatHalf'],
}

const isClosed = (each: Sounding, striking: Instrument) => STOPS[striking]?.includes(each.written)

/** A stroke that was handed to the browser. */
interface Sounding {
  /** The drum that is written, and the one whose sound it is, its own or its stand-in's. */
  written: Instrument
  drum: Instrument
  at: number
  /** The tick of the run that it belongs to, if it is part of one. */
  tick?: number
  /** When it is over, faded out or at the end of its sample. */
  ends: number
  gain: number
  /** From when on it fades out, evenly until it ends, if it does. */
  fades?: number
  /** It has to stop for another one. */
  stopped?: boolean
  source: AudioBufferSourceNode
  level: AudioParam
}

/** The drums of one run, or of a single stroke to listen to. */
export interface Drums {
  /** Plays a stroke at a time on the context's clock. Strokes come in the order they sound. */
  strike: (stroke: Pick<Stroke, 'drum' | 'velocity'> & { tick?: number }, at: number) => void
  /** Strokes from this tick of the run on are not played after all. One that has begun fades out. */
  takeBack: (from: number) => void
  /**
   * Which drums are not heard, from now on. What of them sounds, or was handed to the browser for later, fades out.
   * Their strokes still close the hi-hat: whoever plays along plays them, and an open one would ring on.
   */
  mute: (isMuted: (drum: Instrument) => boolean) => void
  /** How loud the drums are, 0 to 1, at once. */
  setVolume: (volume: number) => void
  /** Silent within 10 ms, also what was handed to the browser for later (rule P8). The drums are of no use afterwards. */
  silence: () => void
}

/**
 * The drums of a sound set, played with the samples that are ready. A stroke is one source and one gain. Open it
 * anew for each run: the takes start over with it (rule S2).
 */
export function openDrums(sound: Sound, set: SoundSet, samples: ReadonlyMap<string, AudioBuffer>, volume: number): Drums {
  const { ctx } = sound
  const bus = openBus(sound, DRUMS_LEVEL * volume)
  const choose = startChoosing(set, (sample) => samples.has(sample))
  let soundings: Sounding[] = []
  let isMuted: Parameters<Drums['mute']>[0] = () => false

  /** Whether a stroke of `striking` stops what sounds. The choke groups are the sound set's, so they go by the drum whose sound it is. */
  const isStopped = (each: Sounding, striking: Pick<Sounding, 'written' | 'drum'>) => {
    const group = set.drums[striking.drum]?.chokeGroup
    return isClosed(each, striking.written) || (group !== undefined && set.drums[each.drum]?.chokedBy?.includes(group))
  }

  /** Ends a stroke now. One that has not begun is not heard at all: faded, its beginning would be. */
  const drop = (each: Sounding) => {
    const now = ctx.currentTime
    if (each.at <= now + BEGUN_S) return fadeOut(each, now, CHOKE_S)
    each.source.stop()
    each.ends = now
  }

  return {
    strike({ drum: written, velocity, tick }, at) {
      if (isMuted(written)) {
        // Not by the choke groups of the sound set: nobody would know why a crash breaks off.
        for (const each of soundings) if (each.at < at && isClosed(each, written)) fadeOut(each, at, CHOKE_S)
        return
      }
      const chosen = choose(written, velocity)
      const buffer = chosen && samples.get(chosen.sample)
      if (!buffer) return
      const { drum, gain, rate, seconds = Infinity } = chosen

      soundings = soundings.filter(({ ends }) => ends > at)
      // What is struck at the same time sounds together.
      for (const each of soundings) if (each.at < at && isStopped(each, { written, drum })) fadeOut(each, at, CHOKE_S)
      makeRoom(soundings.filter((each) => each.drum === drum), MOST_OF_A_DRUM, at)
      makeRoom(soundings, MOST, at)

      const source = ctx.createBufferSource()
      const node = ctx.createGain()
      source.buffer = buffer
      source.playbackRate.value = rate
      node.gain.value = gain
      source.connect(node).connect(bus.input)
      bus.start(source, at)
      const ends = at + Math.min(seconds, buffer.duration / rate)
      const sounding: Sounding = { written, drum, at, tick, ends, gain, source, level: node.gain }
      if (seconds < buffer.duration / rate) {
        // Over its second half, so that a stroke that is cut short still begins as it is.
        sounding.fades = at + seconds / 2
        node.gain.setValueAtTime(gain, sounding.fades)
        node.gain.linearRampToValueAtTime(0, ends)
        source.stop(ends)
      }
      soundings.push(sounding)
    },
    mute(which) {
      isMuted = which
      for (const each of soundings) if (isMuted(each.written)) drop(each)
    },
    takeBack(from) {
      for (const each of soundings) if (each.tick !== undefined && each.tick >= from) drop(each)
    },
    setVolume(volume) {
      bus.input.gain.value = DRUMS_LEVEL * volume
    },
    silence: bus.silence,
  }
}

/** Fades out the oldest, so that one more is not more than `most`. */
function makeRoom(soundings: Sounding[], most: number, at: number) {
  const going = soundings.filter(({ stopped }) => !stopped).sort((a, b) => a.at - b.at)
  for (const each of going.slice(0, Math.max(0, going.length + 1 - most))) fadeOut(each, at, MAKE_ROOM_S)
}

/** Fades a sound out from `at` on, unless it is over by then anyway. */
function fadeOut(sounding: Sounding, at: number, seconds: number) {
  const { level, gain, fades = Infinity, source } = sounding
  sounding.stopped = true
  const ends = at + seconds
  if (sounding.ends <= ends) return
  level.cancelScheduledValues(at)
  // A fade that has begun by then goes on up to there: without its end, which was just cancelled, it would not have begun.
  if (at > fades) level.linearRampToValueAtTime((gain * (sounding.ends - at)) / (sounding.ends - fades), at)
  else level.setValueAtTime(gain, at)
  level.linearRampToValueAtTime(0, ends)
  source.stop(ends)
  sounding.fades = Math.min(fades, at)
  sounding.ends = ends
}
