/**
 * Voice modes of the sheet editor.
 * - single: kick and hi-hat pedal share the stems with the hands (one voice); bars whose rhythms
 *   can't be combined keep a separate feet voice ("fallback bars").
 * - separate: every bar has a hands voice (stems up) and a feet voice (stems down, rests shown).
 */
import { type Beat, beatTicks, type Exercise, KIT, type Measure, measureTicks, type Note, timeSignatures } from '../exercise/model'
import { mergeFeetIntoHands, valuesFor } from '../exercise/toAlphaTex'
import { fitVoice, normalize, voiceOf } from './sheet'

export type VoiceMode = 'single' | 'separate'

export const isFeet = (n: Note) => KIT[n.instrument].voice === 1

const rests = (ticks: number): Beat[] | null => valuesFor(ticks)?.map((v) => ({ ...v, notes: [] })) ?? null

/**
 * The feet notes of `hands` as their own voice: each feet note starts a beat that lasts until the
 * next one, written in plain values. Null when a gap can't be written plainly (e.g. tuplet onsets).
 */
function feetFromOnsets(hands: Beat[], barTicks: number): Beat[] | null {
  const onsets: { at: number; notes: Note[] }[] = []
  let t = 0
  for (const b of hands) {
    const notes = b.notes.filter(isFeet)
    if (notes.length) onsets.push({ at: t, notes })
    t += beatTicks(b)
  }
  const end = Math.max(t, barTicks)
  const out: Beat[] = []
  const lead = rests(onsets[0]?.at ?? end)
  if (!lead) return null
  out.push(...lead)
  for (let i = 0; i < onsets.length; i++) {
    const seg = rests((onsets[i + 1]?.at ?? end) - onsets[i].at)
    if (!seg) return null
    seg[0].notes = onsets[i].notes
    out.push(...seg)
  }
  return out
}

/** The hands rhythm with only the feet notes: always possible, used when onsets can't be written plainly. */
const mirror = (hands: Beat[]): Beat[] =>
  hands.map(({ duration, dots, tuplet, notes }) => ({
    duration,
    ...(dots ? { dots } : {}),
    ...(tuplet ? { tuplet } : {}),
    notes: notes.filter(isFeet),
  }))

function splitMeasure(m: Measure, barTicks: number): Measure {
  const hands = voiceOf(m, 0)
  const feet = voiceOf(m, 1)
  if (feet.some((b) => b.notes.length)) return { ...m, voices: [hands, feet] }
  return {
    ...m,
    voices: [
      hands.map((b) => ({ ...b, notes: b.notes.filter((n) => !isFeet(n)) })),
      feetFromOnsets(hands, barTicks) ?? mirror(hands),
    ],
  }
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
 * The music of a document, independent of voice mode and note order: two documents that print the
 * same in single-voice mode have the same key. Used to tell unsaved changes and no-op edits.
 */
export function musicKey(ex: Exercise): string {
  const merged = mergeFeetIntoHands(normalize(ex))
  const sorted = merged.measures.map((m) => ({
    ...m,
    voices: m.voices.map((beats) =>
      beats.map((b) => ({ ...b, notes: [...b.notes].sort((x, y) => x.instrument.localeCompare(y.instrument)) })),
    ),
  }))
  return JSON.stringify({ ...merged, measures: sorted })
}
