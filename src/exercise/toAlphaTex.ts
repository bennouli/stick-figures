import { clampBpm } from '../audio/metronome'
import {
  type Beat,
  beatTicks,
  type Duration,
  type Exercise,
  isWritable,
  KIT,
  measureTicks,
  type Measure,
  type Note,
  TPQ,
  timeSignatures,
  tupletIn,
} from './model'

const TREMOLO = { 1: 8, 2: 16, 3: 32 } as const

function noteTex(n: Note): string {
  const fx: string[] = []
  if (n.accent === 'accent') fx.push('ac')
  if (n.accent === 'marcato') fx.push('hac')
  if (n.ghost) fx.push('g')
  if (n.staccato) fx.push('st')
  return KIT[n.instrument].tex + (fx.length ? `{${fx.join(' ')}}` : '')
}

function quote(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/** Feet-voice rests go in the lower half of the staff; alphaTab would put them above it. */
const FEET_REST = 'restdisplaypitch D4'
/** An invisible note keeps the timing but draws nothing: no rest, no stem. */
const HIDDEN_REST = `${KIT.kick.tex}{hide}`

export interface TexOptions {
  /** Draw nothing where the feet don't play, instead of rests. Default true. Only used when voices can't be merged. */
  hideFeetRests?: boolean
  /** Put kick/hi-hat pedal on the same stems as the hands (single voice). Default true. */
  mergeVoices?: boolean
}

// ---------------------------------------------------------------------------
// Merging feet into the hands voice. Drums have no sustain, so only onsets
// matter: a feet note either joins the hands beat that starts at the same time,
// or that hands beat is split so a new beat starts there.

const PLAIN: Duration[] = [1, 2, 4, 8, 16, 32, 64]

/** Note values (optionally dotted, no tuplets) that add up to `ticks`, longest first. Null when none do, or when `ticks` are too many (`isWritable`). */
export function valuesFor(ticks: number): Pick<Beat, 'duration' | 'dots'>[] | null {
  if (!isWritable(ticks)) return null
  const out: Pick<Beat, 'duration' | 'dots'>[] = []
  let left = ticks
  for (const d of PLAIN) {
    const t = beatTicks({ duration: d })
    if (left >= t * 1.5 - 0.5 && d < 64) {
      out.push({ duration: d, dots: 1 })
      left -= t * 1.5
    }
    while (left >= t - 0.5) {
      out.push({ duration: d })
      left -= t
    }
  }
  return left > 0.5 ? null : out
}

function stripRhythm(b: Beat): Omit<Beat, 'duration' | 'dots' | 'tuplet'> {
  const { duration: _d, dots: _o, tuplet: _t, ...rest } = b
  return rest
}

/** `hands` with the notes of `feet` on them, splitting plain beats where needed; null when the rhythms can't be combined. */
export function mergeMeasure(hands: Beat[], feet: Beat[], barTicks: number): Beat[] | null {
  let beats: Beat[] = hands.map((b) => ({ ...b, notes: [...b.notes] }))
  const used = beats.reduce((s, b) => s + beatTicks(b), 0)
  if (used < barTicks - 0.5) {
    const pad = valuesFor(barTicks - used)
    if (!pad) return null
    beats = [...beats, ...pad.map((v) => ({ ...v, notes: [] }))]
  }

  let t = 0
  for (const f of feet) {
    const at = t
    t += beatTicks(f)
    if (!f.notes.length) continue
    let start = 0
    let placed = false
    for (let i = 0; i < beats.length && !placed; i++) {
      const b = beats[i]
      const len = beatTicks(b)
      if (Math.abs(start - at) < 0.5) {
        b.notes = [...b.notes, ...f.notes.filter((n) => !b.notes.some((x) => x.instrument === n.instrument))]
        placed = true
      } else if (start < at && at < start + len) {
        if (b.tuplet) return null
        const first = valuesFor(at - start)
        const second = valuesFor(start + len - at)
        if (!first || !second) return null
        const split: Beat[] = [
          ...first.map((v, k) => (k === 0 ? { ...stripRhythm(b), ...v } : { ...v, notes: [] })),
          ...second.map((v, k) => (k === 0 ? { ...v, notes: [...f.notes] } : { ...v, notes: [] })),
        ]
        beats = [...beats.slice(0, i), ...split, ...beats.slice(i + 1)]
        placed = true
      }
      start += len
    }
    if (!placed) return null
  }
  return beats
}

function beatTex(b: Beat, voice: 0 | 1, opts: TexOptions): string {
  const parts: string[] = []

  if (b.grace && b.notes.length) {
    // Grace notes are played by a hand: use the first hand-played drum of the beat.
    const hand = b.notes.find((n) => KIT[n.instrument].voice === 0) ?? b.notes[0]
    const inst = KIT[b.graceInstrument ?? hand.instrument].tex
    // A single grace note is written as an eighth (flam), several as sixteenths (drag/ruff).
    const dur = b.grace === 1 ? 8 : 16
    for (let i = 0; i < b.grace; i++) parts.push(`${inst}.${dur}{gr}`)
  }

  const hidden = voice === 1 && b.notes.length === 0 && opts.hideFeetRests !== false
  const content =
    b.notes.length === 0 ? (hidden ? HIDDEN_REST : 'r') : b.notes.length === 1 ? noteTex(b.notes[0]) : `(${b.notes.map(noteTex).join(' ')})`

  const fx: string[] = []
  if (voice === 1 && b.notes.length === 0 && !hidden) fx.push(FEET_REST)
  if (voice === 0) fx.push('beam up')
  if (b.dots === 1) fx.push('d')
  if (b.dots === 2) fx.push('dd')
  if (b.tuplet) fx.push(`tu ${b.tuplet.n} ${tupletIn(b.tuplet)}`)
  if (b.tremolo) fx.push(`tp ${TREMOLO[b.tremolo]}`)
  if (b.dynamic) fx.push(`dy ${b.dynamic}`)
  const label = [b.sticking, b.text].filter(Boolean).join(' ')
  if (label) fx.push(`txt ${quote(label)}`)

  parts.push(`${content}.${b.duration}${fx.length ? `{${fx.join(' ')}}` : ''}`)
  return parts.join(' ')
}

/** Fills a measure with rests, largest values first. One that is too long gets none (`isWritable`): alphaTab says itself that it cannot draw it. */
function restsFor(ticks: number, voice: 0 | 1, opts: TexOptions): string {
  if (!isWritable(ticks)) return ''
  const out: string[] = []
  let left = ticks
  for (const d of PLAIN) {
    const t = (TPQ * 4) / d
    while (left >= t - 0.5) {
      if (voice === 0) out.push(`r.${d}`)
      else out.push(opts.hideFeetRests !== false ? `${HIDDEN_REST}.${d}` : `r.${d}{${FEET_REST}}`)
      left -= t
    }
  }
  return out.join(' ')
}

/**
 * Moves feet notes onto the hands' stems wherever the rhythm allows it.
 * Bars where it doesn't (e.g. straight kicks under hand triplets) keep two voices.
 */
export function mergeFeetIntoHands(ex: Exercise): Exercise {
  const sigs = timeSignatures(ex)
  return {
    ...ex,
    measures: ex.measures.map((m, mi): Measure => {
      const feet = m.voices[1] ?? []
      if (!feet.some((b) => b.notes.length)) return { ...m, voices: [m.voices[0]] }
      const merged = mergeMeasure(m.voices[0], feet, measureTicks(sigs[mi]))
      return merged ? { ...m, voices: [merged] } : m
    }),
  }
}

export function toAlphaTex(ex: Exercise, opts: TexOptions = {}): string {
  const sigs = timeSignatures(ex)
  const measures = opts.mergeVoices === false ? ex.measures : mergeFeetIntoHands(ex).measures
  const hasFeet = measures.some((m) => (m.voices[1]?.length ?? 0) > 0)

  const voice = (vi: 0 | 1) =>
    measures
      .map((m, mi) => {
        const meta: string[] = []
        if (vi === 0) {
          const ts = sigs[mi]
          const prev = mi === 0 ? undefined : sigs[mi - 1]
          if (!prev || prev.beats !== ts.beats || prev.unit !== ts.unit) meta.push(`\\ts ${ts.beats} ${ts.unit}`)
          if (m.repeatStart) meta.push('\\ro')
          if (m.repeatEnd) meta.push(`\\rc ${m.repeatEnd}`)
        }
        const beats = m.voices[vi] ?? []
        const body = beats.length ? beats.map((b) => beatTex(b, vi, opts)).join(' ') : restsFor(measureTicks(sigs[mi]), vi, opts)
        return [...meta, body].join(' ')
      })
      .join(' |\n')

  const header = [
    `\\title ${quote(ex.title)}`,
    // As the metronome plays it. The editors once stored any number, and alphaTab reads none with an exponent.
    `\\tempo ${clampBpm(ex.tempo.start)}`,
    '.',
    '\\track { instrument percussion }',
    '\\clef neutral',
    '\\articulation defaults',
  ].join('\n')

  return hasFeet
    ? `${header}\n\\voice\n${voice(0)}\n\\voice\n${voice(1)}`
    : `${header}\n${voice(0)}`
}
