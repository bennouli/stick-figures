/**
 * A sound set: the samples playback uses. It has this one shape whatever it came from, the built-in file or an
 * imported sample library (rule S1).
 */

import type { Instrument } from '@/exercise/model'

export interface SoundSet {
  id: string
  name: string
  /** The licence's text. */
  licence?: string
  /** A drum that is not here has no sound of its own and borrows one (`standIns.ts`). */
  drums: Partial<Record<Instrument, DrumSound>>
}

export interface DrumSound {
  /** Softest first. */
  layers: Layer[]
  /** The choke group the drum belongs to, and those whose strokes stop it. */
  chokeGroup?: number
  chokedBy?: number[]
}

/** The recordings of a drum struck about equally hard. */
export interface Layer {
  /** The highest velocity it is for, 1 to 127. It begins above the `upTo` of the layer before. */
  upTo: number
  /** Several recordings of the same, played in turn. */
  takes: Take[]
}

export interface Take {
  /** The key of its data in the `SoundSource`. */
  sample: string
  /**
   * How loud it is at its layer's `upTo`, as a factor. The data of every sample is stored at the same peak, just
   * below full level, so the gains alone tell how the layers and the drums compare.
   */
  gain: number
  /** How long the sample is and how many channels it has: how much room it takes decoded is known from these before it is. */
  seconds: number
  channels: 1 | 2
}

export type SampleData =
  /** A sound file, for the browser to decode. */
  | { kind: 'encoded'; bytes: ArrayBuffer }
  /** Samples of 16 bits, the channels interleaved. */
  | { kind: 'pcm16'; rate: number; channels: 1 | 2; samples: Int16Array }

/** A sound set together with where its samples are read from. */
export interface SoundSource {
  set: SoundSet
  sample(key: string): Promise<SampleData>
}
