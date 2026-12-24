/**
 * Editor prototype B: edit the notation directly.
 * Pure operations on the Exercise model, addressed by a cursor (bar, voice, beat index).
 */
import {
  beatTicks,
  type Beat,
  type Duration,
  type Exercise,
  type Instrument,
  isWritable,
  KIT,
  MAX_TUPLET,
  type Measure,
  measureTicks,
  type Note,
  timeSignatures,
  TPQ,
  type Tuplet,
  tupletIn,
} from '../exercise/model'
import { valuesFor } from '../exercise/toAlphaTex'
import { newId } from '../lib/newId'

export interface Cursor {
  measure: number
  voice: 0 | 1
  /** May equal the voice's length: "append here". */
  beat: number
}

export interface Palette {
  duration: Duration
  dots: 0 | 1
  tuplet?: Tuplet
}

/** The id of a new exercise of the user's own, made as a routine's is (rule E1). The prefix is the one exercises always had. */
export const newExerciseId = () => newId('own')

export const copyExercise = (ex: Exercise, id: string): Exercise => ({ ...structuredClone(ex), id, title: `${ex.title} (copy)`, builtIn: undefined })

export function newSheetExercise(id = newExerciseId()): Exercise {
  return {
    id,
    title: 'New exercise',
    tempo: { start: 80 },
    timeSignature: { beats: 4, unit: 4 },
    measures: [{ voices: [fitVoice([], measureTicks({ beats: 4, unit: 4 }))] }],
  }
}

/** Bar `mi` emptied to rests, so a new or cleared bar is valid even without autofill. */
function restBar(ex: Exercise, mi: number): Exercise {
  const ticks = measureTicks(timeSignatures(ex)[mi])
  return updateMeasure(ex, mi, (m) => ({ ...m, voices: [fitVoice([], ticks)] }))
}

export const voiceOf = (m: Measure, v: 0 | 1): Beat[] => m.voices[v] ?? []

function withVoice(ex: Exercise, mi: number, v: 0 | 1, fn: (beats: Beat[]) => Beat[]): Exercise {
  return {
    ...ex,
    measures: ex.measures.map((m, i) => {
      if (i !== mi) return m
      const voices: [Beat[], Beat[]] = [voiceOf(m, 0), voiceOf(m, 1)]
      voices[v] = fn(voices[v])
      return { ...m, voices }
    }),
  }
}

export function getBeat(ex: Exercise, c: Cursor): Beat | undefined {
  return voiceOf(ex.measures[c.measure], c.voice)[c.beat]
}

export function updateBeat(ex: Exercise, c: Cursor, fn: (b: Beat) => Beat): Exercise {
  return withVoice(ex, c.measure, c.voice, (beats) => beats.map((b, i) => (i === c.beat ? fn(b) : b)))
}

/** Ticks used vs. available in the cursor's bar and voice. */
export function fill(ex: Exercise, measure: number, voice: 0 | 1) {
  const used = voiceOf(ex.measures[measure], voice).reduce((s, b) => s + beatTicks(b), 0)
  const total = measureTicks(timeSignatures(ex)[measure])
  return { used, total }
}

const restFrom = (p: Palette): Beat => ({
  duration: p.duration,
  notes: [],
  ...(p.dots ? { dots: p.dots } : {}),
  ...(p.tuplet ? { tuplet: p.tuplet } : {}),
})

/** Makes sure a beat exists at the cursor (creates a rest with the palette's value). */
export function ensureBeat(ex: Exercise, c: Cursor, p: Palette): Exercise {
  if (getBeat(ex, c)) return ex
  return withVoice(ex, c.measure, c.voice, (beats) => [...beats, restFrom(p)])
}

export function toggleInstrument(ex: Exercise, c: Cursor, inst: Instrument, p: Palette): Exercise {
  return updateBeat(ensureBeat(ex, c, p), c, (b) => {
    const has = b.notes.some((n) => n.instrument === inst)
    const notes: Note[] = has ? b.notes.filter((n) => n.instrument !== inst) : [...b.notes, { instrument: inst }]
    const next: Beat = { ...b, notes }
    // No hand-played drum left: sticking, grace notes and buzz no longer apply.
    if (!notes.some((n) => KIT[n.instrument].voice === 0)) {
      delete next.sticking
      delete next.grace
      delete next.graceInstrument
      delete next.tremolo
    }
    return next
  })
}

export function updateNote(ex: Exercise, c: Cursor, inst: Instrument, fn: (n: Note) => Note): Exercise {
  return updateBeat(ex, c, (b) => ({ ...b, notes: b.notes.map((n) => (n.instrument === inst ? fn(n) : n)) }))
}

export function applyRhythm(ex: Exercise, c: Cursor, p: Palette): Exercise {
  return updateBeat(ensureBeat(ex, c, p), c, (b) => {
    const next: Beat = { ...b, duration: p.duration, dots: p.dots || undefined, tuplet: p.tuplet }
    if (!next.dots) delete next.dots
    if (!next.tuplet) delete next.tuplet
    return next
  })
}

export function deleteBeat(ex: Exercise, c: Cursor): Exercise {
  return withVoice(ex, c.measure, c.voice, (beats) => beats.filter((_, i) => i !== c.beat))
}

export function insertRestBefore(ex: Exercise, c: Cursor, p: Palette): Exercise {
  return withVoice(ex, c.measure, c.voice, (beats) => [...beats.slice(0, c.beat), restFrom(p), ...beats.slice(c.beat)])
}

/**
 * Moves right like in notation software: to the next beat, or appends a new one
 * while the bar has room, or continues in the next bar (created if needed). Coming from the feet it
 * continues in the hands when the next bar has no feet voice; `newBarFeet` gives a created bar one.
 */
export function next(ex: Exercise, c: Cursor, p: Palette, newBarFeet = false): { ex: Exercise; c: Cursor } {
  const beats = voiceOf(ex.measures[c.measure], c.voice)
  if (c.beat + 1 < beats.length) return { ex, c: { ...c, beat: c.beat + 1 } }
  const { used, total } = fill(ex, c.measure, c.voice)
  const at = { ...c, beat: beats.length }
  if (used + beatTicks(restFrom(p)) <= total + 0.5 && c.beat < beats.length) {
    return { ex: ensureBeat(ex, at, p), c: at }
  }
  const following = ex.measures[c.measure + 1]
  const e = following ? ex : { ...ex, measures: [...ex.measures, { voices: [[], []] } satisfies Measure] }
  const feet = following ? voiceOf(following, 1).length > 0 : newBarFeet
  const nc: Cursor = { measure: c.measure + 1, voice: feet ? c.voice : 0, beat: 0 }
  return { ex: ensureBeat(e, nc, p), c: nc }
}

export function prev(ex: Exercise, c: Cursor): Cursor {
  if (c.beat > 0) return { ...c, beat: c.beat - 1 }
  if (c.measure === 0) return c
  const m = ex.measures[c.measure - 1]
  const voice = voiceOf(m, 1).length ? c.voice : 0
  return { measure: c.measure - 1, voice, beat: Math.max(0, voiceOf(m, voice).length - 1) }
}

export function addBar(ex: Exercise, after: number, copy: boolean): Exercise {
  const bar: Measure = copy ? structuredClone(ex.measures[after]) : { voices: [[]] }
  delete bar.repeatStart
  delete bar.repeatEnd
  const next = { ...ex, measures: [...ex.measures.slice(0, after + 1), bar, ...ex.measures.slice(after + 1)] }
  return copy ? next : restBar(next, after + 1)
}

/** The exercise with at least one bar, as everything in the editor expects it: one without any gets a bar of rests. */
export const withABar = (ex: Exercise): Exercise => (ex.measures.length > 0 ? ex : restBar({ ...ex, measures: [{ voices: [[]] }] }, 0))

export function deleteBar(ex: Exercise, index: number): Exercise {
  if (ex.measures.length === 1) return withABar({ ...ex, measures: [] })
  return { ...ex, measures: ex.measures.filter((_, i) => i !== index) }
}

export function updateMeasure(ex: Exercise, index: number, fn: (m: Measure) => Measure): Exercise {
  return { ...ex, measures: ex.measures.map((m, i) => (i === index ? fn(m) : m)) }
}

/** Drops empty feet voices so exercises without kick stay single-voice. */
export function normalize(ex: Exercise): Exercise {
  const hasFeet = ex.measures.some((m) => voiceOf(m, 1).length > 0)
  return {
    ...ex,
    measures: ex.measures.map((m) => ({
      ...m,
      voices: hasFeet ? [voiceOf(m, 0), voiceOf(m, 1)] : [voiceOf(m, 0)],
    })),
  }
}

// ---------------------------------------------------------------------------
// Autofill: keep bars full, like notation software does.
// New notes overwrite following beats; gaps become rests; overflow is kept and flagged.

/**
 * Fills the remainder of a bar with rests, first completing a tuplet group the bar ends in. Never
 * cuts anything: a bar that is too long stays too long (and is marked in the editor), so no input is lost.
 * A bar with more room than can be written as rests stays as it is (`isWritable`).
 */
export function fitVoice(beats: Beat[], barTicks: number): Beat[] {
  const left = barTicks - sumTicks(beats)
  if (left < 0.5 || !isWritable(left)) return beats
  const groupRests = restsToComplete(beats, left)
  const gap = valuesFor(left - sumTicks(groupRests))
  return gap ? [...beats, ...groupRests, ...restsOf(gap)] : beats
}

/** The tuplet rests missing from a group at the end of `beats`; none if it is complete or they need more than `room`. */
function restsToComplete(beats: Beat[], room: number): Beat[] {
  const g = tupletGroup(beats, beats.length - 1)
  if (!g) return []
  const first = beats[g.from]
  const full = plainSpan(first)
  // The shortest span groupEnd accepts that holds these beats.
  let shortest = Math.min(TPQ, full)
  // A tuplet that takes no time has no span: doubling it would never get there.
  if (shortest <= 0) return []
  while (shortest < g.ticks - 0.5) shortest *= 2
  // A lone beat starts a full group of its value, if the bar has room for it.
  const missing = (g.from === g.to && full - g.ticks < room + 0.5 ? full : shortest) - g.ticks
  if (missing > room + 0.5) return []
  const count = missing / beatTicks({ duration: first.duration, tuplet: first.tuplet })
  return equalRests(count, first.duration, first.tuplet!) ?? tupletRests(missing, first.tuplet!) ?? []
}

export function fitAll(ex: Exercise): Exercise {
  const sigs = timeSignatures(ex)
  return {
    ...ex,
    measures: ex.measures.map((m, mi) => {
      const bar = measureTicks(sigs[mi])
      const feet = voiceOf(m, 1)
      return {
        ...m,
        voices: feet.length ? [fitVoice(voiceOf(m, 0), bar), fitVoice(feet, bar)] : [fitVoice(voiceOf(m, 0), bar)],
      }
    }),
  }
}

/**
 * Sets the rhythm of the beat at the cursor, overwriting what follows.
 * Choosing a tuplet starts a complete tuplet group (one beat + rests).
 */
export function overwriteRhythm(ex: Exercise, c: Cursor, p: Palette): Exercise {
  return overwriteRhythmAt(ex, c, p).ex
}

const sumTicks = (bs: Beat[]) => bs.reduce((s, b) => s + beatTicks(b), 0)
const restsOf = (vals: Pick<Beat, 'duration' | 'dots'>[], tuplet?: Tuplet): Beat[] =>
  vals.map((v) => (tuplet ? { ...v, tuplet, notes: [] } : { ...v, notes: [] }))

/** `count` tuplet rests of one value. Null when that is no whole number of rests, or more than a tuplet can have. */
const equalRests = (count: number, duration: Duration, tuplet: Tuplet): Beat[] | null =>
  Number.isInteger(count) && count >= 0 && count <= MAX_TUPLET ? restsOf(Array(count).fill({ duration }), tuplet) : null

/**
 * Rests for the `freed` ticks a shortened beat leaves, as far as the bar is `missing` ticks:
 * in a bar that is too long, shortening first takes away what is too much.
 */
function gapRests(freed: number, missing: number): Beat[] | null {
  const vals = valuesFor(Math.max(0, Math.min(freed, missing)))
  return vals && restsOf(vals)
}

/** Rests filling `ticks` inside a tuplet (e.g. a triplet-16th rest), or null if impossible. */
function tupletRests(ticks: number, t: Tuplet): Beat[] | null {
  if (ticks < 0.5) return []
  const vals = valuesFor((ticks * t.n) / tupletIn(t))
  return vals ? restsOf(vals, t) : null
}

/** The ticks of a full group of the tuplet beat's own value: three triplet eighths = one quarter. */
const plainSpan = (b: Beat) => tupletIn(b.tuplet!) * beatTicks({ duration: b.duration })

/** Whether `ticks` is the length of one undotted plain value. */
function isPlainValue(ticks: number): boolean {
  const power = Math.log2((TPQ * 4) / ticks)
  return Math.abs(power - Math.round(power)) < 1e-6
}

/**
 * Where the group starting at `from` ends (exclusive): at the first beat where it is as long as one
 * plain value, so each long-short pair of a shuffle is a group. Below a quarter it only ends at the
 * full group of its first value: 8 16 16 8 in triplets is one group, not two.
 */
function groupEnd(beats: Beat[], from: number): number {
  const first = beats[from]
  const full = plainSpan(first)
  let sum = 0
  let end = from
  while (beats[end]?.tuplet?.n === first.tuplet!.n) {
    sum += beatTicks(beats[end++])
    const complete = Math.abs(sum - full) < 0.5 || (sum >= Math.min(TPQ, full) - 0.5 && isPlainValue(sum))
    if (complete && end - from > 1) break
  }
  return end
}

/** The tuplet group containing beat i: a run of beats with the same division that fills a plain value. */
export function tupletGroup(beats: Beat[], i: number): { from: number; to: number; ticks: number } | null {
  if (!beats[i]?.tuplet) return null
  let k = 0
  while (k < beats.length) {
    const end = beats[k].tuplet ? groupEnd(beats, k) : k + 1
    if (i < end) return { from: k, to: end - 1, ticks: sumTicks(beats.slice(k, end)) }
    k = end
  }
  return null
}

/**
 * The last `ticks` of a plain beat: what is left when something longer before it covers its start.
 * Its notes stay, on the first value; a remainder no single value fits continues as rests.
 * (A tuplet group covered partly passes a rest: its remainder is plain rests.)
 */
function shortened(b: Beat, ticks: number): Beat[] | null {
  const vals = valuesFor(ticks)
  if (!vals) return null
  if (!b.notes.length) return restsOf(vals)
  const { dots: _dots, ...rest } = b
  const [first, ...more] = vals
  return [{ ...rest, ...first }, ...restsOf(more)]
}

/**
 * Removes `surplus` ticks from the start of `beats`. Beats covered completely go; a plain beat
 * covered partly is shortened; a tuplet group is taken as one piece, the remainder as rests.
 */
function consume(beats: Beat[], surplus: number): Beat[] | null {
  let rest = beats
  while (surplus > 0.5 && rest.length) {
    const g = tupletGroup(rest, 0)
    const n = g ? g.to + 1 : 1
    const len = sumTicks(rest.slice(0, n))
    const piece = rest.slice(0, n)
    rest = rest.slice(n)
    if (len <= surplus + 0.5) surplus -= len
    else {
      const left = shortened(g ? { duration: 4, notes: [] } : piece[0], len - surplus)
      if (!left) return null
      rest = [...left, ...rest]
      surplus = 0
    }
  }
  return rest
}

type Span = { from: number; to: number; ticks: number }
/** The voice's new beats and where the edited beat is, or null when the edit can't keep the bar consistent. */
type Edit = { beats: Beat[]; beat: number } | null

/** The beat at the cursor with the palette's value (an empty beat at an append position). */
function withValue(target: Beat | undefined, p: Palette, t?: Tuplet): Beat {
  const { dots: _dots, tuplet: _tuplet, ...rest } = target ?? { notes: [] }
  return { ...rest, duration: p.duration, ...(p.dots ? { dots: p.dots } : {}), ...(t ? { tuplet: t } : {}) }
}

/** Takes `surplus` ticks from the start of tuplet beats, the remainder of a partly covered one as tuplet rests. */
function consumeInGroup(after: Beat[], surplus: number, t: Tuplet): Beat[] | null {
  let rest = after
  while (surplus > 0.5 && rest.length) {
    const len = beatTicks(rest[0])
    rest = rest.slice(1)
    if (len <= surplus + 0.5) surplus -= len
    else return tupletRests(len - surplus, t)?.concat(rest) ?? null
  }
  return rest
}

/**
 * The group with the rests after it, up to a full group of its first value. Shortening a member can
 * make two groups of one (4 4 4 → 4 8 · 8 4); this is the room to undo that without touching a note.
 */
function withRestsAfter(beats: Beat[], g: Span): Span {
  const first = beats[g.from]
  let { to, ticks } = g
  const isRest = (b?: Beat) => !!b && !b.notes.length && b.tuplet?.n === first.tuplet!.n
  while (ticks < plainSpan(first) - 0.5 && isRest(beats[to + 1])) ticks += beatTicks(beats[++to])
  return { from: g.from, to, ticks }
}

/** Same division: the new value has to fit in the rest of the group. */
function withinGroup(beats: Beat[], i: number, group: Span, p: Palette): Edit {
  const target = beats[i]
  const t = target.tuplet!
  const h = withValue(target, p, t)
  const before = beats.slice(group.from, i)
  const needed = sumTicks(before) + beatTicks(h)
  const g = needed > group.ticks + 0.5 ? withRestsAfter(beats, group) : group
  if (needed > g.ticks + 0.5) return null
  const change = beatTicks(h) - beatTicks(target)
  const rest = beats.slice(i + 1, g.to + 1)
  const after = change < -0.5 ? tupletRests(-change, t)?.concat(rest) : consumeInGroup(rest, change, t)
  if (!after) return null
  return { beats: [...beats.slice(0, g.from), ...before, h, ...after, ...beats.slice(g.to + 1)], beat: i }
}

/** Leaving the tuplet or changing its division: the whole group span is rebuilt from its start. */
function rebuildGroup(beats: Beat[], g: Span, group: Beat[]): Edit {
  const len = sumTicks(group)
  const tail = beats.slice(g.to + 1)
  const fill = len <= g.ticks + 0.5 ? valuesFor(g.ticks - len) : []
  const after = len <= g.ticks + 0.5 ? tail : consume(tail, len - g.ticks)
  if (!fill || !after) return null
  return { beats: [...beats.slice(0, g.from), ...group, ...restsOf(fill), ...after], beat: g.from }
}

/**
 * A plain beat (or a new beat at the end). Longer: following beats are consumed as far as it is
 * longer. Shorter: the gap becomes rests right after it, so later beats keep their place in time.
 */
function plainBeat(beats: Beat[], i: number, group: Beat[], barTicks: number): Edit {
  const len = sumTicks(group)
  const old = beats[i] ? beatTicks(beats[i]) : 0
  const tail = beats.slice(i + 1)
  const shorter = len < old - 0.5
  const gap = shorter ? gapRests(old - len, barTicks - (sumTicks(beats) - old + len)) : []
  const after = shorter ? tail : consume(tail, len - old)
  if (!gap || !after) return null
  return { beats: [...beats.slice(0, i), ...group, ...gap, ...after], beat: i }
}

/**
 * Like overwriteRhythm, and also returns where the edited beat ended up. Tuplet groups are kept
 * whole: an edit inside a group stays inside it, and leaving or changing a tuplet rebuilds the whole
 * group from its start. An edit that can't keep the bar consistent changes nothing.
 */
export function overwriteRhythmAt(ex: Exercise, c: Cursor, p: Palette): { ex: Exercise; beat: number } {
  const beats = voiceOf(ex.measures[c.measure], c.voice)
  const target = beats[c.beat]
  const g = target ? tupletGroup(beats, c.beat) : null
  // A new group starts with one beat followed by rests of the same tuplet value, all without a dot.
  const group = [withValue(target, p.tuplet ? { ...p, dots: 0 } : p, p.tuplet), ...((p.tuplet && equalRests(p.tuplet.n - 1, p.duration, p.tuplet)) ?? [])]
  const edit = !g
    ? plainBeat(beats, c.beat, group, measureTicks(timeSignatures(ex)[c.measure]))
    : p.tuplet?.n === target.tuplet?.n
      ? withinGroup(beats, c.beat, g, p)
      : rebuildGroup(beats, g, group)
  return edit ? { ex: withVoice(ex, c.measure, c.voice, () => edit.beats), beat: edit.beat } : { ex, beat: c.beat }
}

/** Turns the beat at the cursor into a rest of the same length. */
export function clearBeat(ex: Exercise, c: Cursor): Exercise {
  return updateBeat(ex, c, (b) => ({ duration: b.duration, dots: b.dots, tuplet: b.tuplet, notes: [] }))
}

/**
 * Delete with autofill on:
 * - a note in a bar that isn't too long becomes a rest (keeps the rhythm),
 * - a rest, or anything in a bar that is too long, is removed; the gap is refilled afterwards.
 * Tuplet groups stay whole: a note in one always becomes a rest, and its rests go only all together,
 * once the group has no notes left.
 */
export function deleteWithAutofill(ex: Exercise, c: Cursor): { ex: Exercise; beat: number } {
  const beats = voiceOf(ex.measures[c.measure], c.voice)
  const b = beats[c.beat]
  if (!b) return { ex, beat: c.beat }
  const { used, total } = fill(ex, c.measure, c.voice)
  if (b.notes.length && (b.tuplet || used <= total + 0.5)) return { ex: clearBeat(ex, c), beat: c.beat }

  const { from, to } = tupletGroup(beats, c.beat) ?? { from: c.beat, to: c.beat }
  if (beats.slice(from, to + 1).some((x) => x.notes.length) && b.tuplet) return { ex, beat: c.beat }
  const next = withVoice(ex, c.measure, c.voice, (bs) => [...bs.slice(0, from), ...bs.slice(to + 1)])
  return { ex: next, beat: Math.max(0, Math.min(from, beats.length - (to - from + 1) - 1)) }
}

export function clearBar(ex: Exercise, index: number): Exercise {
  return restBar(ex, index)
}
