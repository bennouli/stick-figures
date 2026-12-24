/** Mixes the regions of one stroke down to one sample, as the library would play them (rule I7). Plain arithmetic, no Web Audio. */

import type { SampleData } from '../model'
import { bySquare, type Envelope, type Region } from './library'

/** A sound as numbers from -1 to 1, one array for each channel. */
export interface Decoded {
  rate: number
  channels: Float32Array[]
}

export interface Mixed {
  data: Extract<SampleData, { kind: 'pcm16' }>
  /** The peak it had before it was brought to the one that all samples are stored at. */
  peak: number
  seconds: number
}

/** The peak that every sample is stored at, -1 dBFS, as in the built-in set. */
export const STORED_PEAK = 10 ** (-1 / 20)
/** What rings longer is cut, and fades out before that. In seconds. */
export const LONGEST = 10
const FADE = 0.5
/** How many frames are mixed before a pause. Four octaves up it takes some milliseconds. */
const PIECE = 4096

/** A mix that regions are added to one after the other, so that only one of them is in memory at a time. */
export function startMix(velocity: number) {
  let rate = 0
  let left = new Float32Array()
  let right = left
  let length = 0
  let isCut = false

  return {
    /**
     * Adds a region of a sound. `fileRate` is what its frames are counted at. It stops after every piece of it, for the
     * page to get its turn: a sound that is played much higher than it is takes long.
     */
    *add(region: Region, sound: Decoded, fileRate = sound.rate): Generator<void, void> {
      const [first, second = first] = sound.channels
      if (!first || !(sound.rate > 0)) return
      if (rate === 0) {
        // The regions of a stroke can differ in rate, and those still to come may have more to them than the first.
        rate = Math.min(48000, Math.max(44100, sound.rate))
        left = new Float32Array(LONGEST * rate)
        right = new Float32Array(LONGEST * rate)
      }
      const inFile = sound.rate / fileRate
      const from = Math.max(0, (region.offset ?? 0) * inFile)
      const end = Math.min(first.length, (region.end ?? Infinity) * inFile)
      const step = (sound.rate / rate) * 2 ** (within(region.cents ?? 0, 4800) / 1200)
      const loop = region.loop && loopIn(region.loop.from * inFile, Math.min(end, region.loop.end * inFile))
      const wanted = loop ? Infinity : Math.max(0, Math.ceil((end - from) / step))
      const frames = Math.min(left.length, wanted)

      const level = 10 ** (within(region.level ?? 0, 144) / 20) * (region.loudness ?? bySquare)(velocity)
      // Equal power, and 1 in the middle: a mono sample there is as loud as a stereo one that is the same on both sides.
      const angle = ((within(region.pan ?? 0, 1) + 1) * Math.PI) / 4
      const toLeft = level * Math.SQRT2 * Math.cos(angle)
      const toRight = level * Math.SQRT2 * Math.sin(angle)

      const read = { from, end, step, loop }
      const [firstAt, secondAt] = [readerOf(first, read), readerOf(second, read)]
      const envelopeAt = region.envelope && envelopeOf(region.envelope)
      for (let frame = 0; frame < frames; frame++) {
        if (frame % PIECE === PIECE - 1) yield
        const gain = envelopeAt ? envelopeAt(frame / rate) : 1
        const value = firstAt(frame) * gain
        left[frame] += value * toLeft
        right[frame] += (second === first ? value : secondAt(frame) * gain) * toRight
      }
      length = Math.max(length, frames)
      isCut ||= wanted > frames
    },

    /** The sample, or null when there is nothing to hear. */
    finish(): Mixed | null {
      if (isCut) fadeOut([left, right], length, FADE * rate)
      let peak = 0
      for (let frame = 0; frame < length; frame++) peak = Math.max(peak, Math.abs(left[frame]) || 0, Math.abs(right[frame]) || 0)
      if (peak === 0 || !Number.isFinite(peak)) return null

      const scale = (STORED_PEAK * 32767) / peak
      // A broken file can hold what is no number.
      const stored = (value: number) => Math.round(value * scale) || 0
      // What is silent at the end takes room and is not heard.
      while (stored(left[length - 1]) === 0 && stored(right[length - 1]) === 0) length--
      let channels: 1 | 2 = 1
      for (let frame = 0; frame < length && channels === 1; frame++) if (stored(left[frame]) !== stored(right[frame])) channels = 2

      const samples = new Int16Array(length * channels)
      for (let frame = 0; frame < length; frame++) {
        samples[frame * channels] = stored(left[frame])
        if (channels === 2) samples[frame * 2 + 1] = stored(right[frame])
      }
      return { data: { kind: 'pcm16', rate, channels, samples }, peak, seconds: length / rate }
    },
  }
}

const within = (value: number, most: number) => (Number.isNaN(value) ? 0 : Math.min(most, Math.max(-most, value)))

/** A loop that is too short or turned around is none. */
const loopIn = (from: number, end: number) => (from >= 0 && end - from >= 1 ? { from, end } : undefined)

function fadeOut(channels: Float32Array[], length: number, frames: number): void {
  for (let frame = Math.max(0, Math.round(length - frames)); frame < length; frame++) {
    const gain = Math.cos(((frame - (length - frames)) / frames) * Math.PI) / 2 + 0.5
    for (const channel of channels) channel[frame] *= gain
  }
}

function envelopeOf({ delay = 0, attack = 0, hold = 0, decay = 0, sustain = 1 }: Envelope): (seconds: number) => number {
  return (seconds) => {
    let at = seconds - delay
    if (at < 0) return 0
    if (at < attack) return at / attack
    at -= attack + hold
    if (at < 0) return 1
    const fallen = decay > 0 ? 10 ** ((-100 * at) / decay / 20) : 0
    // 100 dB down is silence, which 0 at the end of the scale stands for.
    return Math.max(sustain, fallen > 1e-5 ? fallen : 0)
  }
}

/** How a sound is read: which frames, how far apart, and which are repeated. */
interface Reading {
  from: number
  end: number
  step: number
  loop?: { from: number; end: number }
}

/** How many zeros of the sinc are used on each side, and how finely each stretch between two of them is stored. */
const ZEROS = 12
const FINE = 4096

let table: Float32Array | undefined
/** A sinc under a Hann window: what lies between the frames of a sound, without the harshness of drawing straight lines. */
function sinc(): Float32Array {
  if (table) return table
  table = new Float32Array(ZEROS * FINE + 2)
  table[0] = 1
  for (let index = 1; index <= ZEROS * FINE; index++) {
    const x = (Math.PI * index) / FINE
    table[index] = (Math.sin(x) / x) * (Math.cos(x / ZEROS) / 2 + 0.5)
  }
  return table
}

/** Reads a channel at the pace of the mix: gives the value of its nth frame there. */
function readerOf(channel: Float32Array, { from, end, step, loop }: Reading): (frame: number) => number {
  const placeOf = (frame: number) => {
    const at = from + frame * step
    return loop && at >= loop.end ? loop.from + ((at - loop.from) % (loop.end - loop.from)) : at
  }
  const isWhole = step === 1 && [from, loop?.from ?? 0, loop?.end ?? 0].every(Number.isInteger)
  if (isWhole) return (frame) => channel[placeOf(frame)] ?? 0

  const weights = sinc()
  // Played faster, the sound has parts that are too high for the mix. A wider sinc leaves them out.
  const width = Math.max(1, step)
  const reach = ZEROS * width
  const last = Math.min(channel.length, Math.ceil(end)) - 1
  return (frame) => {
    const at = placeOf(frame)
    let sum = 0
    for (let index = Math.max(0, Math.ceil(at - reach)); index <= Math.min(last, at + reach); index++) {
      sum += channel[index] * weights[Math.round((Math.abs(at - index) / width) * FINE)]
    }
    return sum / width
  }
}
