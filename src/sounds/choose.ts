import type { Instrument } from '@/exercise/model'
import { layerAt, layersOf, levelAt, levelOf } from './layers'
import type { SoundSet } from './model'
import { type SoundFor, soundFor } from './standIns'

/** What to play for one stroke: a sample, and how. `gain` is all there is to its level. */
export interface Chosen extends SoundFor {
  sample: string
}

/**
 * Chooses what each stroke of one run is played with: the layer by its velocity, and that layer's takes in turn
 * (rule S2). Call it anew for each run, so that a run sounds as the one before. Strokes are to be asked for in the
 * order they sound.
 *
 * `isReady` says whether a sample is decoded. Where a layer has none that is, the nearest layer that has one is
 * played instead, as loud as the velocity asks for. null: there is nothing to play.
 */
export function startChoosing(set: SoundSet, isReady: (sample: string) => boolean = () => true): (drum: Instrument, velocity: number) => Chosen | null {
  const turns = new Map<string, number>()

  return (drum, velocity) => {
    const sound = soundFor(set, drum)
    if (!sound) return null
    const layers = layersOf(set, sound.drum)
    const wanted = layerAt(layers, velocity)
    const [nearest] = layers
      .map((layer, index) => ({ index, level: levelOf(layer), takes: layer.takes.filter((take) => isReady(take.sample)) }))
      .filter(({ takes }) => takes.length > 0)
      .sort((a, b) => Math.abs(a.index - wanted) - Math.abs(b.index - wanted))
    if (!nearest) return null

    // By the drum that sounds and not the one that is written, so that the two do not play the same take one after the other.
    const turnOf = `${sound.drum} ${nearest.index}`
    const turn = turns.get(turnOf) ?? 0
    turns.set(turnOf, turn + 1)
    const take = nearest.takes[turn % nearest.takes.length]
    // The takes of a layer are not equally loud, and stay so.
    return { ...sound, sample: take.sample, gain: sound.gain * levelAt(layers, velocity) * (take.gain / nearest.level) }
  }
}
