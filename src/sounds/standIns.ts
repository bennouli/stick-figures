/**
 * What a drum is played with that has no sound in a sound set: the sound of another one, its stand-in,
 * changed to fit (rule S8). The changes are proposals and were not tried by ear.
 */

import type { Instrument } from '@/exercise/model'
import { layersOf } from './layers'
import type { SoundSet } from './model'

/** What is done to a borrowed sound: louder or quieter in dB, tuned in semitones, faded out after so many seconds. */
interface Change {
  level?: number
  semitones?: number
  seconds?: number
}

type StandIn = [drum: Instrument, change?: Change]

/** For each drum its stand-ins, the best first. Without a kick or a snare a sound set is no use, so they have none. */
const STAND_INS: Record<Instrument, StandIn[]> = {
  kick: [],
  hihatPedal: [['hihat', { level: -6 }]],
  snare: [],
  snareRim: [['snare', { level: 3 }]],
  snareCrossStick: [['snareRim', { level: -8 }], ['snare', { level: -8 }]],
  hihat: [['hihatPedal'], ['hihatOpen', { seconds: 0.12 }]],
  hihatHalf: [['hihatOpen', { seconds: 0.5 }], ['hihat']],
  hihatOpen: [['hihatHalf'], ['crash', { level: -9 }]],
  tomHigh: [['tomMid', { semitones: 4 }], ['tomFloor', { semitones: 8 }]],
  tomMid: [['tomHigh', { semitones: -4 }], ['tomFloor', { semitones: 4 }]],
  tomFloor: [['tomMid', { semitones: -4 }], ['tomHigh', { semitones: -8 }]],
  ride: [['crash', { level: -8 }]],
  rideBell: [['ride', { level: 4 }]],
  crash: [['crash2'], ['ride', { level: 6 }]],
  crash2: [['crash', { semitones: -1 }]],
  splash: [['crash', { semitones: 8, seconds: 1.2 }]],
  china: [['crash']],
}

/** The sound a drum is played with. */
export interface SoundFor {
  /** Whose sound it is: the drum's own, or that of its stand-in. */
  drum: Instrument
  /** How much louder it is played than the sound set says, as a factor. */
  gain: number
  /** How fast it is played: 2 is an octave up. */
  rate: number
  /** After how many seconds it has faded out. Left out: it rings to its end. */
  seconds?: number
}

/**
 * The sound `drum` is played with. A stand-in that has no sound itself is stood in for in turn; those of the
 * drum's own list come first. null: the sound set has nothing for it, and it stays silent.
 */
export function soundFor(set: SoundSet, drum: Instrument): SoundFor | null {
  // Level by level: the drum itself, its stand-ins, theirs. A drum comes up once, as crash and ride name each other.
  const seen = new Set([drum])
  const candidates: SoundFor[] = [{ drum, gain: 1, rate: 1 }]
  for (const candidate of candidates) {
    if (layersOf(set, candidate.drum).length > 0) return candidate
    for (const [standIn, change] of STAND_INS[candidate.drum]) {
      if (seen.has(standIn)) continue
      seen.add(standIn)
      candidates.push(changed(candidate, standIn, change))
    }
  }
  return null
}

function changed(before: SoundFor, drum: Instrument, { level = 0, semitones = 0, seconds }: Change = {}): SoundFor {
  const limits = [before.seconds, seconds].filter((limit) => limit !== undefined)
  return {
    drum,
    gain: before.gain * 10 ** (level / 20),
    rate: before.rate * 2 ** (semitones / 12),
    ...(limits.length > 0 && { seconds: Math.min(...limits) }),
  }
}
