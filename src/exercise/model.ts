/**
 * Exercise data model. Plain JSON-serializable objects, so exercises can be
 * stored in the device store now and in the account later.
 *
 * Structure follows notation, not a step grid: measures -> voices -> beats -> notes.
 * Voice 0 is hands (stems up), voice 1 is feet (stems down).
 */

export const KIT = {
  kick: { label: 'Kick', short: 'BD', tex: 'kickhit', voice: 1 },
  hihatPedal: { label: 'Hi-hat pedal', short: 'HP', tex: 'pedalhihathit', voice: 1 },
  snare: { label: 'Snare', short: 'SN', tex: 'snarehit', voice: 0 },
  snareRim: { label: 'Snare rimshot', short: 'RS', tex: 'snarerimshot', voice: 0 },
  snareCrossStick: { label: 'Cross-stick', short: 'XS', tex: 'snaresidestick', voice: 0 },
  hihat: { label: 'Hi-hat closed', short: 'HH', tex: 'hihatclosed', voice: 0 },
  hihatHalf: { label: 'Hi-hat half open', short: 'H½', tex: 'hihathalf', voice: 0 },
  hihatOpen: { label: 'Hi-hat open', short: 'HO', tex: 'hihatopen', voice: 0 },
  tomHigh: { label: 'High tom', short: 'T1', tex: 'hightomhit', voice: 0 },
  tomMid: { label: 'Mid tom', short: 'T2', tex: 'midtomhit', voice: 0 },
  tomFloor: { label: 'Floor tom', short: 'FT', tex: 'lowtomhit', voice: 0 },
  ride: { label: 'Ride', short: 'RD', tex: 'ridemiddle', voice: 0 },
  rideBell: { label: 'Ride bell', short: 'RB', tex: 'ridebell', voice: 0 },
  crash: { label: 'Crash', short: 'CR', tex: 'crashhighhit', voice: 0 },
  crash2: { label: 'Crash 2', short: 'C2', tex: 'crashmediumhit', voice: 0 },
  splash: { label: 'Splash', short: 'SP', tex: 'splashhit', voice: 0 },
  china: { label: 'China', short: 'CH', tex: 'chinahit', voice: 0 },
} as const

export type Instrument = keyof typeof KIT

/** 1 = whole, 4 = quarter, 16 = sixteenth … */
export type Duration = 1 | 2 | 4 | 8 | 16 | 32 | 64

export interface Tuplet {
  /** e.g. 3 for triplets, 5 for quintuplets */
  n: number
  /** played in the time of `in` normal notes; defaults to the next lower power of two */
  in?: number
}

export interface Note {
  instrument: Instrument
  /** accent = >, marcato = ^ */
  accent?: 'accent' | 'marcato'
  ghost?: boolean
  staccato?: boolean
}

export type Sticking = 'R' | 'L' | 'RL' | 'B'

export type Dynamic = 'ppp' | 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff' | 'fff'

export interface Beat {
  duration: Duration
  dots?: 0 | 1 | 2
  tuplet?: Tuplet
  /** Empty = rest. */
  notes: Note[]
  /** Grace notes before the beat: 1 = flam, 2 = drag, 3 = ruff. Played on `graceInstrument` (default: first note). */
  grace?: 1 | 2 | 3
  graceInstrument?: Instrument
  /** Tremolo strokes: 1 = eighths, 2 = sixteenths, 3 = thirty-seconds (buzz/roll). */
  tremolo?: 1 | 2 | 3
  sticking?: Sticking
  dynamic?: Dynamic
  text?: string
}

/**
 * The note of a beat that its grace notes belong to: the first drum played by hand, since a hand plays them.
 * They are on its drum unless the beat names another one. The beat has to have a note.
 */
export const mainNote = (b: Beat): Note => b.notes.find((n) => KIT[n.instrument].voice === 0) ?? b.notes[0]

export interface TimeSignature {
  beats: number
  unit: 2 | 4 | 8 | 16
}

export interface Measure {
  /** Only needed when it changes. */
  timeSignature?: TimeSignature
  repeatStart?: boolean
  /** Total play count at the end of a repeat, e.g. 2. */
  repeatEnd?: number
  /** [hands, feet]. Feet voice is optional. */
  voices: [Beat[]] | [Beat[], Beat[]]
}

export interface Exercise {
  id: string
  title: string
  description?: string
  /** Suggested tempo range in BPM. */
  tempo: { start: number; target?: number }
  timeSignature: TimeSignature
  measures: Measure[]
  tags?: string[]
  /** true for exercises shipped with the app */
  builtIn?: boolean
}

// ---------------------------------------------------------------------------
// Timing helpers (used for validation, editor and later timing analysis)

/** Ticks per quarter note. Divisible by 2,3,5,7 so common tuplets stay integral. */
export const TPQ = 3360

export function tupletIn(t: Tuplet): number {
  if (t.in) return t.in
  let p = 1
  while (p * 2 < t.n) p *= 2
  return p
}

export function beatTicks(b: Pick<Beat, 'duration' | 'dots' | 'tuplet'>): number {
  let ticks = (TPQ * 4) / b.duration
  let add = ticks
  for (let i = 0; i < (b.dots ?? 0); i++) {
    add /= 2
    ticks += add
  }
  if (b.tuplet) ticks = (ticks * tupletIn(b.tuplet)) / b.tuplet.n
  return ticks
}

export function measureTicks(ts: TimeSignature): number {
  return (TPQ * 4 * ts.beats) / ts.unit
}

/** The most beats a bar can have: twice what the editor offers, and as many as alphaTab draws. */
export const MAX_BEATS = 32
/** The highest number a tuplet can have, both of its notes and of the normal notes whose time they take. */
export const MAX_TUPLET = 64
/** The most often a repeat can be played. */
export const MAX_PLAYS = 1000

/** The ticks of the longest bar there can be. */
const LONGEST_BAR = measureTicks({ beats: MAX_BEATS, unit: 2 })

/**
 * Whether `ticks` are few enough to be written as note values. Whatever writes values until some ticks are
 * used up asks here first, so it always comes to an end. More than the longest bar has is not written,
 * and neither is what is no number of ticks: a tuplet of 0 notes makes one.
 */
export const isWritable = (ticks: number) => ticks <= LONGEST_BAR

/** Resolves the effective time signature of every measure. */
export function timeSignatures(ex: Exercise): TimeSignature[] {
  let ts = ex.timeSignature
  return ex.measures.map((m) => (ts = m.timeSignature ?? ts))
}

export interface ValidationIssue {
  measure: number
  voice: number
  message: string
}

export function validate(ex: Exercise): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const sigs = timeSignatures(ex)
  ex.measures.forEach((m, mi) => {
    const expected = measureTicks(sigs[mi])
    m.voices.forEach((beats, vi) => {
      if (vi === 1 && beats.length === 0) return
      const total = beats.reduce((sum, b) => sum + beatTicks(b), 0)
      if (Math.abs(total - expected) > 0.5) {
        issues.push({
          measure: mi,
          voice: vi,
          message: `Measure ${mi + 1}, ${vi === 0 ? 'hands' : 'feet'}: ${(total / TPQ).toFixed(2)} of ${(expected / TPQ).toFixed(2)} quarters`,
        })
      }
    })
  })
  return issues
}
