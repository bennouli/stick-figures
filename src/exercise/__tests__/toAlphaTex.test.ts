import { describe, expect, it } from 'vitest'
import { ODD_EXERCISES } from '../../test/oddNumbers'
import { type Beat, type Duration, type Exercise, type Instrument, MAX_BEATS, measureTicks } from '../model'
import { mergeFeetIntoHands, toAlphaTex, valuesFor } from '../toAlphaTex'

const rest = (duration: Duration): Beat => ({ duration, notes: [] })
const hit = (duration: Duration, ...drums: Instrument[]): Beat => ({ duration, notes: drums.map((instrument) => ({ instrument })) })
const triplet = (duration: Duration, ...drums: Instrument[]): Beat => ({ ...hit(duration, ...drums), tuplet: { n: 3 } })

const twoVoices = (hands: Beat[], feet: Beat[]): Exercise => ({
  id: 'test',
  title: 'Test',
  tempo: { start: 80 },
  timeSignature: { beats: 4, unit: 4 },
  measures: [{ voices: [hands, feet] }],
})

const eighthHats = () => Array.from({ length: 8 }, () => hit(8, 'hihat'))
const drums = (beats: Beat[]) => beats.map((b) => b.notes.map((n) => n.instrument).join('+') || '-')

const oneVoice = (beats: Beat[]): Exercise => ({ ...twoVoices(beats, []), measures: [{ voices: [beats] }] })

describe('beat tools in the notation', () => {
  it('draws a flam as one eighth grace note on the first hand-played drum', () => {
    const tex = toAlphaTex(oneVoice([{ ...hit(4, 'kick', 'snare'), grace: 1 }, rest(4), rest(2)]))
    expect(tex.match(/\{gr\}/g)).toHaveLength(1)
  })

  it('draws a drag as two sixteenth grace notes, a ruff as three', () => {
    expect(toAlphaTex(oneVoice([{ ...hit(4, 'snare'), grace: 2 }, rest(4), rest(2)])).match(/\.16\{gr\}/g)).toHaveLength(2)
    expect(toAlphaTex(oneVoice([{ ...hit(4, 'snare'), grace: 3 }, rest(4), rest(2)])).match(/\.16\{gr\}/g)).toHaveLength(3)
  })

  it('plays the grace notes on the hand drum, not on the kick', () => {
    const onSnare = toAlphaTex(oneVoice([{ ...hit(4, 'kick', 'snare'), grace: 1 }, rest(4), rest(2)]))
    const snareOnly = toAlphaTex(oneVoice([{ ...hit(4, 'snare'), grace: 1 }, rest(4), rest(2)]))
    const grace = (tex: string) => tex.match(/(\S+)\.8\{gr\}/)![1]
    expect(grace(onSnare)).toBe(grace(snareOnly))
  })
})

describe('feet rests', () => {
  const fallback = () => twoVoices([triplet(8, 'snare'), triplet(8, 'snare'), triplet(8, 'snare'), rest(4), rest(2)], [hit(8, 'kick'), hit(8, 'kick'), rest(4), rest(2)])

  it('are hidden in a fallback bar of the single-voice convention', () => {
    expect(toAlphaTex(fallback())).not.toContain('restdisplaypitch')
  })

  it('are shown when asked for (separate voices)', () => {
    expect(toAlphaTex(fallback(), { mergeVoices: false, hideFeetRests: false })).toContain('restdisplaypitch')
  })
})

describe('an empty voice', () => {
  /** A 7/8 bar without a beat, before one with feet in it, so that both voices are written. */
  const bars: Exercise = { ...twoVoices([], []), timeSignature: { beats: 7, unit: 8 }, measures: [{ voices: [[], []] }, { voices: [[], [hit(2, 'kick'), rest(4), rest(8)]] }] }
  /** The first bar of each voice, as it is written. */
  const firstBars = (hideFeetRests: boolean) => [...toAlphaTex(bars, { mergeVoices: false, hideFeetRests }).matchAll(/\\voice\n(.*) \|/g)].map(([, bar]) => bar)

  it('is filled with rests, the longest first', () => {
    expect(firstBars(false)).toEqual(['\\ts 7 8 r.2 r.4 r.8', 'r.2{restdisplaypitch D4} r.4{restdisplaypitch D4} r.8{restdisplaypitch D4}'])
  })

  it('draws nothing for the feet when their rests are hidden', () => {
    expect(firstBars(true)).toEqual(['\\ts 7 8 r.2 r.4 r.8', 'kickhit{hide}.2 kickhit{hide}.4 kickhit{hide}.8'])
  })
})

describe('merging feet into the hands voice', () => {
  it('puts a kick on the hands beat that starts at the same time, sharing its stem', () => {
    const ex = twoVoices(eighthHats(), [hit(4, 'kick'), rest(4), hit(4, 'kick'), rest(4)])
    const m = mergeFeetIntoHands(ex).measures[0]
    expect(m.voices).toHaveLength(1)
    expect(drums(m.voices[0])).toEqual(['hihat+kick', 'hihat', 'hihat', 'hihat', 'hihat+kick', 'hihat', 'hihat', 'hihat'])
  })

  it('splits a hands beat where a kick starts inside it', () => {
    const ex = twoVoices([hit(4, 'snare'), rest(4), rest(2)], [rest(8), hit(8, 'kick'), rest(4), rest(2)])
    const [hands] = mergeFeetIntoHands(ex).measures[0].voices
    expect(hands.map((b) => b.duration)).toEqual([8, 8, 4, 2])
    expect(drums(hands)).toEqual(['snare', 'kick', '-', '-'])
  })

  it('splits a later hands beat at the kick (the and of 2)', () => {
    const ex = twoVoices([hit(4, 'snare'), hit(4, 'snare'), rest(2)], [rest(4), rest(8), hit(8, 'kick'), rest(2)])
    const [hands] = mergeFeetIntoHands(ex).measures[0].voices
    expect(hands.map((b) => b.duration)).toEqual([4, 8, 8, 2])
    expect(drums(hands)).toEqual(['snare', 'snare', 'kick', '-'])
  })

  it('pads a short hands voice with rests so later kicks have a beat to join', () => {
    const ex = twoVoices([hit(2, 'snare')], [rest(2), hit(4, 'kick'), rest(4)])
    const [hands] = mergeFeetIntoHands(ex).measures[0].voices
    expect(hands.map((b) => b.duration)).toEqual([2, 2])
    expect(drums(hands)).toEqual(['snare', 'kick'])
  })

  it('keeps two voices where the rhythms cannot combine (straight kicks under triplets)', () => {
    const hands = [triplet(8, 'snare'), triplet(8, 'snare'), triplet(8, 'snare'), rest(4), rest(2)]
    const ex = twoVoices(hands, [rest(8), hit(8, 'kick'), rest(4), rest(2)])
    expect(mergeFeetIntoHands(ex).measures[0].voices).toHaveLength(2)
  })

  it('drops a feet voice without notes', () => {
    const ex = twoVoices(eighthHats(), [rest(1)])
    expect(mergeFeetIntoHands(ex).measures[0].voices).toEqual([ex.measures[0].voices[0]])
  })

  it('renders merged bars as one voice, and fallback bars as two', () => {
    const merged = twoVoices(eighthHats(), [hit(4, 'kick'), rest(4), hit(4, 'kick'), rest(4)])
    expect(toAlphaTex(merged)).not.toContain('\\voice')
    const fallback = twoVoices([triplet(8, 'snare'), triplet(8, 'snare'), triplet(8, 'snare'), rest(4), rest(2)], [rest(8), hit(8, 'kick'), rest(4), rest(2)])
    expect(toAlphaTex(fallback).match(/\\voice/g)).toHaveLength(2)
  })

  it('keeps the voices apart when merging is turned off', () => {
    const ex = twoVoices(eighthHats(), [hit(4, 'kick'), rest(4), hit(4, 'kick'), rest(4)])
    const tex = toAlphaTex(ex, { mergeVoices: false, hideFeetRests: false })
    expect(tex.match(/\\voice/g)).toHaveLength(2)
    expect(tex).toContain('r.4{restdisplaypitch D4}')
  })
})

describe('numbers the app does not write', () => {
  it.each(ODD_EXERCISES)('D10: the notation of an exercise comes to an end with %s', (_, odd) => {
    for (const mergeVoices of [true, false]) expect(toAlphaTex(odd, { mergeVoices }).length).toBeLessThan(1000)
  })

  it.each([[80, 80], [1, 20], [-5, 20], [1e-7, 20], [99.6, 100], [5000, 300], [1e21, 300]])('D10: a stored tempo of %d is written as %d, the tempo the metronome plays it at', (stored, written) => {
    expect(toAlphaTex({ ...oneVoice([rest(1)]), tempo: { start: stored } })).toContain(`\\tempo ${written}\n`)
  })

  it('D10: the longest bar there can be is filled, and nothing longer', () => {
    const longest = measureTicks({ beats: MAX_BEATS, unit: 2 })
    expect(valuesFor(longest)?.reduce((beats, { duration, dots }) => beats + (dots ? 1.5 : 1) / duration, 0)).toBe(MAX_BEATS / 2)
    expect(valuesFor(longest + 1)).toBeNull()
    expect(valuesFor(Number.POSITIVE_INFINITY)).toBeNull()
    expect(valuesFor(Number.NaN)).toBeNull()
  })

  it('D10: an empty bar of the longest kind is drawn as rests, and one that is longer without any', () => {
    const empty = (beats: number): Exercise => ({ ...oneVoice([]), timeSignature: { beats, unit: 2 } })
    expect(toAlphaTex(empty(MAX_BEATS)).match(/r\.1/g)).toHaveLength(MAX_BEATS / 2)
    expect(toAlphaTex(empty(MAX_BEATS + 1))).not.toMatch(/r\./)
  })
})
