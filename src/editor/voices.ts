/**
 * Voice modes of the sheet editor.
 * - single: kick and hi-hat pedal share the stems with the hands (one voice); bars whose rhythms
 *   can't be combined keep a separate feet voice ("fallback bars").
 * - separate: every bar has a hands voice (stems up) and a feet voice (stems down, rests shown).
 */
import { type Beat, beatTicks, type Exercise, KIT, type Measure, measureTicks, type Note, timeSignatures } from '../exercise/model'
import { mergeFeetIntoHands, mergeMeasure, valuesFor } from '../exercise/toAlphaTex'
import { fitVoice, normalize, voiceOf } from './sheet'

export type VoiceMode = 'single' | 'separate'

export const isFeet = (n: Note) => KIT[n.instrument].voice === 1

const rests = (ticks: number): Beat[] | null => valuesFor(ticks)?.map((v) => ({ ...v, notes: [] })) ?? null

interface Onset {
  at: number
  beat: Beat
}

/** Every hands beat with feet notes as a feet beat of the same value, with its start; and where the hands end. */
function feetOnsets(hands: Beat[]): { onsets: Onset[]; end: number } {
  const onsets: Onset[] = []
  let at = 0
  for (const b of hands) {
    const notes = b.notes.filter(isFeet)
    if (notes.length) onsets.push({ at, beat: { duration: b.duration, ...(b.dots ? { dots: b.dots } : {}), notes } })
    at += beatTicks(b)
  }
  return { onsets, end: at }
}

/**
 * The feet notes of `hands` as their own voice: each feet note keeps the value of the hands beat it
 * was on, and the gaps between are rests in plain values. Null when that can't be written plainly
 * (a feet note on a tuplet beat).
 */
function feetFromOnsets(hands: Beat[], barTicks: number): Beat[] | null {
  if (hands.some((b) => b.tuplet && b.notes.some(isFeet))) return null
  const { onsets, end } = feetOnsets(hands)
  const stops = [...onsets.map((o) => o.at), Math.max(end, barTicks)]
  const lead = rests(stops[0])
  const pieces = onsets.map((o, i) => {
    const gap = rests(stops[i + 1] - o.at - beatTicks(o.beat))
    return gap && [o.beat, ...gap]
  })
  if (!lead || pieces.some((p) => !p)) return null
  return [...lead, ...pieces.flatMap((p) => p!)]
}

/** The hands rhythm with only the feet notes: always possible, used when onsets can't be written plainly. */
const mirror = (hands: Beat[]): Beat[] =>
  hands.map(({ duration, dots, tuplet, notes }) => ({
    duration,
    ...(dots ? { dots } : {}),
    ...(tuplet ? { tuplet } : {}),
    notes: notes.filter(isFeet),
  }))

const withoutFeet = (b: Beat): Beat => ({ ...b, notes: b.notes.filter((n) => !isFeet(n)) })

/** Moves the feet notes of `hands` into an existing feet voice. One its rhythm has no place for stays in the hands. */
function moveIntoFeet(hands: Beat[], feet: Beat[], barTicks: number): [Beat[], Beat[]] {
  const left = [...hands]
  let into = feet
  hands.forEach((b, i) => {
    if (!b.notes.some(isFeet)) return
    const only = mirror(hands).map((x, k) => (k === i ? x : { ...x, notes: [] }))
    const merged = mergeMeasure(into, only, barTicks)
    if (!merged) return
    into = merged
    left[i] = withoutFeet(b)
  })
  return [left, into]
}

function splitMeasure(m: Measure, barTicks: number): Measure {
  const hands = voiceOf(m, 0)
  const feet = voiceOf(m, 1)
  const feetInHands = hands.some((b) => b.notes.some(isFeet))
  // A feet voice of rests only is kept as written, unless feet notes from the hands take its place.
  const keepsFeet = feet.some((b) => b.notes.length) || (feet.length > 0 && !feetInHands)
  const voices: [Beat[], Beat[]] = keepsFeet
    ? moveIntoFeet(hands, feet, barTicks)
    : [hands.map(withoutFeet), feetFromOnsets(hands, barTicks) ?? mirror(hands)]
  return { ...m, voices }
}

/** Moves kick and hi-hat pedal out of the hands into a feet voice in every bar. */
export function splitFeet(ex: Exercise): Exercise {
  const sigs = timeSignatures(ex)
  return { ...ex, measures: ex.measures.map((m, i) => splitMeasure(m, measureTicks(sigs[i]))) }
}

/** Gives every bar without a feet voice a feet voice of rests (separate mode keeps both voices everywhere). */
export function fitFeet(ex: Exercise): Exercise {
  const sigs = timeSignatures(ex)
  return {
    ...ex,
    measures: ex.measures.map((m, i) =>
      voiceOf(m, 1).length ? m : { ...m, voices: [voiceOf(m, 0), fitVoice([], measureTicks(sigs[i]))] },
    ),
  }
}

/** The document in the shape the mode edits. */
export const toMode = (ex: Exercise, mode: VoiceMode): Exercise => (mode === 'separate' ? splitFeet(ex) : mergeFeetIntoHands(ex))

/**
 * A document's content as a string, independent of note order within a beat and of property order. Two documents in the
 * same voice mode with the same key print the same. Used to tell unsaved changes and no-op edits.
 */
export function musicKey(ex: Exercise): string {
  const n = normalize(ex)
  const sorted = n.measures.map((m) => ({
    ...m,
    voices: m.voices.map((beats) =>
      beats.map((b) => ({ ...b, notes: [...b.notes].sort((x, y) => x.instrument.localeCompare(y.instrument)) })),
    ),
  }))
  return JSON.stringify({ ...n, measures: sorted }, sortKeys)
}

/** JSON.stringify replacer that writes the properties of every object in alphabetical order. */
const sortKeys = (_: string, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v
