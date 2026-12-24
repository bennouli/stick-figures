import type { Instrument } from '@/exercise/model'
import type { DrumSound, SoundSet } from '@/sounds/model'
import { vi } from 'vitest'
import { zipOf } from './zip'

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

/**
 * From now on the network has this sound set as the built-in one, and nothing else. A sample is no sound, but says
 * what it is called, so that `sound.heard` can tell. Gives the function that is asked instead of the network.
 */
export async function answerWithSounds(set: SoundSet) {
  const samples = Object.values(set.drums).flatMap(({ layers }) => layers.flatMap(({ takes }) => takes))
  const zip = await zipOf([
    { name: 'sound-set.json', content: JSON.stringify({ ...set, id: 'built-in' }) },
    { name: 'LICENCE.txt', content: 'Free to use' },
    ...samples.map(({ sample, seconds, channels }) => ({ name: sample, content: JSON.stringify({ sample, seconds, channels }) })),
  ])
  const bytes = await zip.arrayBuffer()
  const network = vi.fn(async (_file: string) => new Response(bytes))
  vi.stubGlobal('fetch', network)
  return network
}

/** A sound set in which each of these drums has one layer with one take, at full level. */
export const soundSetOf = (...drums: Instrument[]): SoundSet => soundSet(Object.fromEntries(drums.map((drum) => [drum, drumSound(drum, [[127, 1]])])))
