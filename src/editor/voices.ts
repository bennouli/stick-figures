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
 * The feet notes of `hands` as their own voice: each feet note keeps the value of the hands beat it
 * was on, and the gaps between are rests in plain values. Null when that can't be written plainly
 * (a feet note on a tuplet beat).
 */
function feetFromOnsets(hands: Beat[], barTicks: number): Beat[] | null {
  const onsets: { at: number; beat: Beat }[] = []
  let t = 0
  for (const b of hands) {
    const notes = b.notes.filter(isFeet)
    if (notes.length) onsets.push({ at: t, beat: { duration: b.duration, ...(b.dots ? { dots: b.dots } : {}), notes } })
    t += beatTicks(b)
  }
  if (hands.some((b) => b.tuplet && b.notes.some(isFeet))) return null
  const out = rests(onsets[0]?.at ?? Math.max(t, barTicks))
  for (let i = 0; i < onsets.length && out; i++) {
    const { at, beat } = onsets[i]
    const gap = rests((onsets[i + 1]?.at ?? Math.max(t, barTicks)) - at - beatTicks(beat))
    if (!gap) return null
    out.push(beat, ...gap)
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
