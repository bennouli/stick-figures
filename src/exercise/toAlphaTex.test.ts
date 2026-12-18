import { describe, expect, it } from 'vitest'
import type { Beat, Duration, Exercise, Instrument } from './model'
import { mergeFeetIntoHands, toAlphaTex } from './toAlphaTex'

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
