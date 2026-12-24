import { type Instrument, KIT } from '@/exercise/model'
import { DecodedSamples } from '@/playback/samples'
import { openBuiltIn } from '@/sounds/builtIn'
import type { SoundSet, SoundSource } from '@/sounds/model'

export interface Ready {
  source: SoundSource
  set: SoundSet
  samples: ReadonlyMap<string, AudioBuffer>
}

export const DRUMS = Object.keys(KIT) as Instrument[]

/** All samples of a sound set, decoded as the app does it before it plays. */
export async function decoded(source: SoundSource, rate: number): Promise<Ready> {
  const keys = Object.values(source.set.drums).flatMap(({ layers }) => layers.flatMap(({ takes }) => takes.map(({ sample }) => sample)))
  const samples = await new DecodedSamples(Infinity).load(source, [...new Set(keys)], new OfflineAudioContext(2, 1, rate), new AbortController().signal)
  return { source, set: source.set, samples }
}

export const builtIn = async (rate: number): Promise<Ready> => decoded(await openBuiltIn(), rate)

/** A sound that is as loud from its first frame to its last, on the left only. So its beginning and its end can be measured to the frame, and a click, which is on both sides, told from it. */
export function steady(rate: number, seconds: number, drums = DRUMS): Promise<Ready> {
  const samples = new Int16Array(2 * Math.round(rate * seconds)).map((_, index) => (index % 2 ? 0 : 32767))
  const layersOf = (sample: string) => [{ upTo: 127, takes: [{ sample, gain: 1, seconds, channels: 2 as const }] }]
  const set: SoundSet = { id: 'steady', name: 'Steady', drums: Object.fromEntries(drums.map((drum) => [drum, { layers: layersOf(drum) }])) }
  return decoded({ set, sample: async () => ({ kind: 'pcm16', rate, channels: 2, samples }) }, rate)
}
