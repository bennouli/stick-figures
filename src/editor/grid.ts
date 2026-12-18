/**
 * Editor prototype A: step grid where every beat has its own subdivision.
 * That keeps tap-to-place editing but still allows triplets, quintuplets etc.
 * The grid is only an editing aid; it converts to the notation-based Exercise model.
 */
import {
  type Beat,
  type Duration,
  type Exercise,
  type Instrument,
  KIT,
  type Note,
  type Sticking,
  type TimeSignature,
} from '../exercise/model'

export type CellState = 'normal' | 'accent' | 'ghost'

export interface Step {
  notes: Partial<Record<Instrument, CellState>>
  sticking?: Sticking
  grace?: 1 | 2 | 3
  tremolo?: 1 | 2 | 3
}

export interface GridBeat {
  subdivision: number
  steps: Step[]
}

export interface GridMeasure {
  beats: GridBeat[]
}

export interface GridDoc {
  id: string
  title: string
  description: string
  tempo: number
  timeSignature: TimeSignature
  rows: Instrument[]
  measures: GridMeasure[]
}

export const SUBDIVISIONS = [1, 2, 3, 4, 5, 6, 8] as const

export const DEFAULT_ROWS: Instrument[] = [
  'crash',
  'ride',
  'hihatOpen',
  'hihat',
  'tomHigh',
  'tomMid',
  'snare',
  'tomFloor',
  'kick',
  'hihatPedal',
]

export const emptyBeat = (subdivision: number): GridBeat => ({
  subdivision,
  steps: Array.from({ length: subdivision }, () => ({ notes: {} })),
})

export const emptyMeasure = (ts: TimeSignature, subdivision = 4): GridMeasure => ({
  beats: Array.from({ length: ts.beats }, () => emptyBeat(ts.unit === 8 ? Math.min(subdivision, 2) : subdivision)),
})

export function newGridDoc(): GridDoc {
  const ts: TimeSignature = { beats: 4, unit: 4 }
  return {
    id: `own-${Date.now().toString(36)}`,
    title: 'New exercise',
    description: '',
    tempo: 80,
    timeSignature: ts,
    rows: DEFAULT_ROWS,
    measures: [emptyMeasure(ts, 2)],
  }
}

/** Changes a beat's subdivision, keeping notes that land on the same position. */
export function resubdivide(beat: GridBeat, subdivision: number): GridBeat {
  const next = emptyBeat(subdivision)
  beat.steps.forEach((step, i) => {
    const pos = (i * subdivision) / beat.subdivision
    if (Number.isInteger(pos) && Object.keys(step.notes).length) next.steps[pos] = step
  })
  return next
}

// ---------------------------------------------------------------------------
// Grid -> Exercise

function largestPow2(k: number): number {
  let p = 1
  while (p * 2 <= k) p *= 2
  return p
}

/**
 * Splits a length of `k` steps (each worth 1/`base` of a whole note) into note values.
 * First entry carries the note, the rest become rests.
 */
function splitLength(k: number, base: number): { duration: Duration; dots: 0 | 1 }[] {
  const out: { duration: Duration; dots: 0 | 1 }[] = []
  let left = k
  while (left > 0) {
    // dotted value: 3 * 2^m steps
    const p = largestPow2(left)
    if (p >= 2 && left >= p + p / 2) {
      out.push({ duration: (base / p) as Duration, dots: 1 })
      left -= p + p / 2
      continue
    }
    const d = base / p
    out.push({ duration: d as Duration, dots: 0 })
    left -= p
  }
  return out
}

function tupletFor(subdivision: number) {
  const inN = largestPow2(subdivision)
  return inN === subdivision ? undefined : { n: subdivision, in: inN }
}

function voiceBeats(m: GridMeasure, unit: number, voice: 0 | 1, rows: Instrument[]): Beat[] {
  const out: Beat[] = []
  for (const gb of m.beats) {
    const s = gb.subdivision
    const tuplet = tupletFor(s)
    // Whole-note value of one step (as a note value): unit * largestPow2(s)
    const base = unit * largestPow2(s)
    const events = gb.steps.map((step) => {
      const notes: Note[] = rows
        .filter((inst) => KIT[inst].voice === voice && step.notes[inst])
        .map((inst) => {
          const st = step.notes[inst]!
          return {
            instrument: inst,
            ...(st === 'accent' ? { accent: 'accent' as const } : {}),
            ...(st === 'ghost' ? { ghost: true } : {}),
          }
        })
      return { step, notes }
    })

    if (events.every((e) => e.notes.length === 0)) {
      out.push({ duration: unit as Duration, notes: [] })
      continue
    }

    let i = 0
    while (i < events.length) {
      const start = i
      i++
      while (i < events.length && events[i].notes.length === 0) i++
      const { step, notes } = events[start]
      const parts = splitLength(i - start, base)
      parts.forEach((p, pi) => {
        const isNote = pi === 0 && notes.length > 0
        const beat: Beat = { duration: p.duration, notes: isNote ? notes : [] }
        if (p.dots) beat.dots = p.dots
        if (tuplet) beat.tuplet = tuplet
        if (isNote && voice === 0) {
          if (step.sticking) beat.sticking = step.sticking
          if (step.grace) beat.grace = step.grace
          if (step.tremolo) beat.tremolo = step.tremolo
        }
        out.push(beat)
      })
    }
  }
  return out
}

export function gridToExercise(doc: GridDoc): Exercise {
  const unit = doc.timeSignature.unit
  const hasFeet = doc.measures.some((m) =>
    m.beats.some((b) => b.steps.some((s) => Object.keys(s.notes).some((k) => KIT[k as Instrument].voice === 1))),
  )
  return {
    id: doc.id,
    title: doc.title,
    description: doc.description || undefined,
    tempo: { start: doc.tempo },
    timeSignature: doc.timeSignature,
    measures: doc.measures.map((m) => ({
      voices: hasFeet
        ? [voiceBeats(m, unit, 0, doc.rows), voiceBeats(m, unit, 1, doc.rows)]
        : [voiceBeats(m, unit, 0, doc.rows)],
    })),
  }
}

// ---------------------------------------------------------------------------
// Labels

const NAMES_QUARTER: Record<number, string> = {
  1: 'Quarter',
  2: '8ths',
  3: 'Triplets',
  4: '16ths',
  5: 'Quintuplets',
  6: 'Sextuplets',
  8: '32nds',
}
const NAMES_EIGHTH: Record<number, string> = {
  1: '8th',
  2: '16ths',
  3: '16th triplets',
  4: '32nds',
  5: 'Quintuplets',
  6: 'Sextuplets',
  8: '64ths',
}

export function subdivisionName(subdivision: number, unit: number): string {
  return (unit === 8 ? NAMES_EIGHTH : NAMES_QUARTER)[subdivision] ?? `${subdivision}`
}

const COUNTS: Record<number, string[]> = {
  2: ['+'],
  3: ['trip', 'let'],
  4: ['e', '+', 'a'],
  6: ['la', 'li', '+', 'la', 'li'],
}

/** Spoken count of a step, e.g. "1 e + a" for sixteenths. */
export function countLabel(beat: number, step: number, subdivision: number): string {
  if (step === 0) return String(beat + 1)
  return COUNTS[subdivision]?.[step - 1] ?? '·'
}
