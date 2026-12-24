import type { Instrument } from '@/exercise/model'
import type { DrumSound, SoundSet } from '@/sounds/model'

/** A layer for a test: the highest velocity it is for, and the gain of each of its takes. */
type LayerOf = [upTo: number, ...gains: number[]]

/**
 * A drum with these layers. Its samples are named after the drum, the layer and the take, counted from 1:
 * `snare-2-1` is the first take of the second layer. Each is 1 second of stereo unless `size` says otherwise.
 */
export const drumSound = (name: string, layers: LayerOf[], size: { seconds: number; channels: 1 | 2 } = { seconds: 1, channels: 2 }): DrumSound => ({
  layers: layers.map(([upTo, ...gains], layer) => ({
    upTo,
    takes: gains.map((gain, take) => ({ sample: `${name}-${layer + 1}-${take + 1}`, gain, ...size })),
  })),
})

export const soundSet = (drums: Partial<Record<Instrument, DrumSound>>): SoundSet => ({ id: 'test', name: 'Test', drums })

/** A sound set in which each of these drums has one layer with one take, at full level. */
export const soundSetOf = (...drums: Instrument[]): SoundSet => soundSet(Object.fromEntries(drums.map((drum) => [drum, drumSound(drum, [[127, 1]])])))
