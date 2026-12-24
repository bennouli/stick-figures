/**
 * A sample library as every reader describes it, whatever format it came in. A reader only says what is there: which
 * sound belongs to which drum is found by `match.ts`, and the samples are chosen and mixed by `make.ts`.
 */

import type { SampleData } from '../model'

export interface Library {
  name: string
  /** The licence's text. */
  licence?: string
  /** In the library's own order, without those that have no sample. */
  sounds: LibrarySound[]
  /**
   * Reads a sample. It is called when the sample is needed, which can be more than once, so nothing has to be kept in
   * memory. One that is not there or is broken comes as an `UnusableFile`; the import goes on without it.
   */
  sample(key: string): Promise<SampleData>
}

/** One thing that can be struck: a drum, or one way of striking it. */
export interface LibrarySound {
  /** Unique in the library. */
  id: string
  /** What the user sees, and what is matched. Without marks of velocity and running numbers. */
  name: string
  /** What the format itself says it is, such as the type of an instrument in Hydrogen. It is trusted more than the name. */
  type?: string
  /** What else it is called, the most telling first: labels, or the paths of its files with their folders. */
  otherNames?: string[]
  /** The MIDI note it is on; 60 is c4. Several sounds can be on one, such as a hi-hat's in all its openings. */
  note?: number
  regions: Region[]
  /** The groups it belongs to, and those whose strokes stop it. */
  chokeGroups?: number[]
  chokedBy?: number[]
}

/**
 * A sample and when it is played. All the regions that fit a stroke sound together: the microphones of one recording
 * are several regions, and so are the two sides of a stereo pair.
 */
export interface Region {
  /** The key of its data in `Library.sample`: its path in the library, which the user is told when it cannot be read. */
  sample: string
  /** The velocities it is for, both ends included. Left out: all of them, 1 to 127. */
  velocities?: [lowest: number, highest: number]
  /** It plays on every `of`th stroke, at first on stroke `at`, counted from 0. */
  turn?: { at: number; of: number }
  /** It plays when a random number between 0 and 1 falls into this range. */
  chance?: { from: number; below: number }
  /** The first frame that is played and the first that is not, in frames of the file as it is in the library. */
  offset?: number
  end?: number
  /** These frames are repeated for as long as the envelope can be heard. It is no use without one that falls. */
  loop?: { from: number; end: number }
  /** In dB, with everything that does not depend on the velocity. */
  level?: number
  /** How loud a stroke is at this velocity, as a factor. Left out: `bySquare`. */
  loudness?: (velocity: number) => number
  /** From -1, left, to 1, right, at equal power. In a stereo sample it changes the balance of the two sides. */
  pan?: number
  /** How much higher it is played than it was recorded. */
  cents?: number
  envelope?: Envelope
}

/** How the level of a sample goes, in seconds. A drum is not held, so there is no release. */
export interface Envelope {
  /** Silence before the attack. The sample runs meanwhile. */
  delay?: number
  attack?: number
  hold?: number
  /** How long it takes to fall by 100 dB, evenly in dB. It ends at `sustain`. */
  decay?: number
  /** A factor from 0 to 1, which is the default. */
  sustain?: number
}

/** How loudness follows the velocity in SFZ and SF2 unless a library says otherwise. */
export const bySquare = (velocity: number) => (velocity / 127) ** 2
/** How loudness follows the velocity in Hydrogen, and in a folder of WAV files, which cannot say it. */
export const byVelocity = (velocity: number) => velocity / 127
