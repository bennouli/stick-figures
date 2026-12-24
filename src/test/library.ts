/** Sample libraries for tests, as a reader would describe them. */

import type { Library, LibrarySound, Region } from '@/sounds/library/library'
import type { SampleData } from '@/sounds/model'

type Pcm = Extract<SampleData, { kind: 'pcm16' }>

/** A sound of a library. Its id is its name, and it has one region with a sample of that name unless `more` says otherwise. */
export const librarySound = (name: string, more: Partial<LibrarySound> = {}): LibrarySound => ({ id: name, name, regions: [{ sample: name }], ...more })

/** A library with these sounds. A sample that is not in `samples` is a short click at half of full level. */
export const libraryOf = (sounds: LibrarySound[], samples: Record<string, SampleData> = {}): Library => ({
  name: 'Test library',
  sounds,
  sample: async (key) => samples[key] ?? pcmOf([0.5, -0.5, 0.25, -0.25]),
})

/** Raw samples from numbers between -1 and 1, one list for each channel. */
export function pcmOf(left: number[] | Float32Array, right?: number[] | Float32Array, rate = 48000): Pcm {
  const channels = right ? 2 : 1
  const samples = new Int16Array(left.length * channels)
  for (let frame = 0; frame < left.length; frame++) {
    samples[frame * channels] = Math.round(left[frame] * 32767)
    if (right) samples[frame * 2 + 1] = Math.round(right[frame] * 32767)
  }
  return { kind: 'pcm16', rate, channels, samples }
}

/** A region for these velocities. */
export const regionFor = (sample: string, lowest: number, highest: number, more: Partial<Region> = {}): Region => ({ sample, velocities: [lowest, highest], ...more })
