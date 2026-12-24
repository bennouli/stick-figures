import { openSound } from '@/audio/output'
import type { Instrument } from '@/exercise/model'
import { type Drums, openDrums } from '@/playback/drums'
import { DecodedSamples } from '@/playback/samples'
import { playbackSettings } from '@/playback/settings'
import { decode } from '../library/decode'
import type { Library } from '../library/library'
import { trySound } from '../library/make'
import type { SoundSource } from '../model'

/** A loud stroke, so that the sound is easy to tell. */
const VELOCITY = 100
const SAMPLE = 'heard'

/** One stroke of a library's sound: the drum it is written for, and the one whose sound that is, itself or its stand-in. */
export interface Trial {
  sound: string
  drum: Instrument
  playedWith: Instrument
}

let sounding: Drums | undefined
let loading = new AbortController()

/** Ends what is heard, and what is being loaded to be heard. */
export function stopHearing() {
  loading.abort()
  sounding?.silence()
  sounding = undefined
}

/**
 * Plays one stroke, as the drum will sound with it (rule I6). Has to be called from a tap, or the browser does not let
 * it sound. false: the sound cannot be read, or is silent. It fails with the signal's reason when another one is asked for.
 */
export async function hear(library: Library, { sound: id, drum, playedWith }: Trial): Promise<boolean> {
  stopHearing()
  loading = new AbortController()
  const { signal } = loading
  const [sound, { sample }] = await Promise.all([openSound(), trySound(library, id, { decode, signal })])
  signal.throwIfAborted()
  if (sample?.kind !== 'pcm16') return false

  const take = { sample: SAMPLE, gain: 1, seconds: sample.samples.length / sample.channels / sample.rate, channels: sample.channels }
  const source: SoundSource = {
    set: { id: SAMPLE, name: '', drums: { [playedWith]: { layers: [{ upTo: 127, takes: [take] }] } } },
    sample: async () => sample,
  }
  const samples = await new DecodedSamples().load(source, [SAMPLE], sound.ctx, signal)
  signal.throwIfAborted()
  // With the drums turned off in the settings, nobody would know why nothing is heard.
  sounding = openDrums(sound, source.set, samples, playbackSettings().volume || 0.8)
  sounding.strike({ drum, velocity: VELOCITY }, sound.ctx.currentTime)
  return true
}
