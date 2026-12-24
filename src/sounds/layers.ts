import type { Instrument } from '@/exercise/model'
import type { Layer, SoundSet } from './model'

/** The layers of a drum that can be heard: those with a take. */
export const layersOf = (set: SoundSet, drum: Instrument): Layer[] => set.drums[drum]?.layers.filter((layer) => layer.takes.length > 0) ?? []

/** Which of a drum's layers a stroke of this velocity gets: the first that goes up to it, or else the loudest (rule S2). */
export function layerAt(layers: Layer[], velocity: number): number {
  const index = layers.findIndex((layer) => velocity <= layer.upTo)
  return index < 0 ? layers.length - 1 : index
}

/** The least a level counts as, -80 dB: a layer of silence would have no place on a scale in dB. */
const SILENCE = 0.0001

/** How loud a layer is at its top: the mean of its takes. */
export const levelOf = (layer: Layer) => Math.max(SILENCE, layer.takes.reduce((sum, take) => sum + take.gain, 0) / layer.takes.length)

/**
 * How loud a drum is at this velocity, as a factor. At the top of a layer it is that layer's level. Below, it falls
 * evenly in dB to the level of the layer before, so that nothing jumps where one layer takes over from another. The
 * softest layer has none before it and falls with the square of the velocity, as SFZ does by default.
 */
export function levelAt(layers: Layer[], velocity: number): number {
  const index = layerAt(layers, velocity)
  const { upTo } = layers[index]
  const top = levelOf(layers[index])
  if (velocity >= upTo) return top
  if (index === 0) return top * (velocity / upTo) ** 2
  // A layer that is quieter than the one before stays as it is: softer strokes must not get louder.
  const bottom = Math.min(top, levelOf(layers[index - 1]))
  const from = layers[index - 1].upTo
  return bottom * (top / bottom) ** ((velocity - from) / (upTo - from))
}
