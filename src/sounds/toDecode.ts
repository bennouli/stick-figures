import type { Instrument } from '@/exercise/model'
import { layerAt, layersOf } from './layers'
import type { Layer, SoundSet, Take } from './model'
import { soundFor } from './standIns'

/** The most decoded sound that is kept, in bytes (rule S5). Tablets end a page that holds much more. */
export const MOST_DECODED = 128_000_000

/** A decoded sample is one 32-bit number per channel, at the rate of the audio context. */
const decodedBytes = (take: Take, rate: number) => Math.ceil(take.seconds * rate) * take.channels * 4

/**
 * The samples to decode for these strokes, the most important first: one for every drum, so that each is heard, then
 * one for every other layer that is played, then the layers' second takes, and so on. Within each round what is
 * played most comes first. The list ends where `room` is used up, so takes are left out first and then layers.
 */
export function samplesToDecode(set: SoundSet, strokes: Iterable<{ drum: Instrument; velocity: number }>, rate: number, room = MOST_DECODED): string[] {
  // How often each layer is played, by the drum it belongs to.
  const played = new Map<Instrument, Map<Layer, number>>()
  for (const { drum, velocity } of strokes) {
    const sound = soundFor(set, drum)
    if (!sound) continue
    const layers = layersOf(set, sound.drum)
    const layer = layers[layerAt(layers, velocity)]
    const times = played.get(sound.drum) ?? new Map<Layer, number>()
    played.set(sound.drum, times.set(layer, (times.get(layer) ?? 0) + 1))
  }

  const mostFirst = (times: Iterable<[Layer, number]>) => [...times].sort(([, a], [, b]) => b - a)
  const ofEachDrum = [...played.values()].map(mostFirst)
  const layers = [...mostFirst(ofEachDrum.map(([first]) => first)), ...mostFirst(ofEachDrum.flatMap(([, ...others]) => others))].map(([layer]) => layer)

  const samples = new Set<string>()
  const rounds = Math.max(0, ...layers.map((layer) => layer.takes.length))
  for (let round = 0; round < rounds; round++) {
    for (const layer of layers) {
      const take = layer.takes[round]
      if (!take || samples.has(take.sample)) continue
      room -= decodedBytes(take, rate)
      if (room < 0) return [...samples]
      samples.add(take.sample)
    }
  }
  return [...samples]
}
