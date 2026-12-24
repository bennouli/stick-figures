import { describe, expect, it } from 'vitest'
import { type Beat, type Duration, type Exercise, type Instrument, validate } from '../../exercise/model'
import { mergeFeetIntoHands } from '../../exercise/toAlphaTex'
import { fitFeet, musicKey, splitFeet, toMode } from '../voices'

const rest = (duration: Duration): Beat => ({ duration, notes: [] })
const hit = (duration: Duration, ...drums: Instrument[]): Beat => ({ duration, notes: drums.map((instrument) => ({ instrument })) })
const triplet = (duration: Duration, ...drums: Instrument[]): Beat => ({ ...hit(duration, ...drums), tuplet: { n: 3 } })

const exercise = (...bars: Beat[][][]): Exercise => ({
  id: 'test',
  title: 'Test',
  tempo: { start: 80 },
  timeSignature: { beats: 4, unit: 4 },
  measures: bars.map((voices) => ({ voices: voices as [Beat[]] | [Beat[], Beat[]] })),
})

const shape = (beats: Beat[]) => beats.map((b) => `${b.duration}${b.dots ? '.' : ''}${b.tuplet ? `t${b.tuplet.n}` : ''}:${b.notes.map((n) => n.instrument).join('+') || '-'}`)

const rockBeat = () => [hit(8, 'hihat', 'kick'), hit(8, 'hihat'), hit(8, 'hihat', 'snare'), hit(8, 'hihat', 'kick'), hit(8, 'hihat', 'kick'), hit(8, 'hihat'), hit(8, 'hihat', 'snare'), hit(8, 'hihat')]

describe('splitting feet into their own voice', () => {
  it('moves kick and pedal into a feet voice, each with its hands value and rests between', () => {
    const [m] = splitFeet(exercise([rockBeat()])).measures
    expect(shape(m.voices[0])).toEqual(['8:hihat', '8:hihat', '8:hihat+snare', '8:hihat', '8:hihat', '8:hihat', '8:hihat+snare', '8:hihat'])
    expect(shape(m.voices[1]!)).toEqual(['8:kick', '4:-', '8:kick', '8:kick', '4.:-'])
  })

  it('gives a bar without feet notes a whole-bar feet rest', () => {
    const [m] = splitFeet(exercise([[hit(4, 'snare'), rest(4), rest(2)]])).measures
    expect(shape(m.voices[1]!)).toEqual(['1:-'])
  })

  it('starts the feet voice with a rest when the first kick comes later', () => {
    const [m] = splitFeet(exercise([[hit(4, 'snare'), hit(4, 'kick'), rest(2)]])).measures
    expect(shape(m.voices[0])).toEqual(['4:snare', '4:-', '2:-'])
    expect(shape(m.voices[1]!)).toEqual(['4:-', '4:kick', '2:-'])
  })

  it('copies the hands rhythm when the gaps cannot be written as plain values', () => {
    const [m] = splitFeet(exercise([[triplet(8, 'snare', 'kick'), triplet(8, 'snare'), triplet(8, 'kick'), rest(4), rest(2)]])).measures
    expect(shape(m.voices[1]!)).toEqual(['8t3:kick', '8t3:-', '8t3:kick', '4:-', '2:-'])
  })

  it('a lone kick on beat 1 is a quarter, not a whole note', () => {
    const [m] = splitFeet(exercise([[hit(4, 'kick'), hit(4, 'snare'), rest(2)]])).measures
    expect(shape(m.voices[1]!)).toEqual(['4:kick', '2.:-'])
  })

  it('keeps a dotted value', () => {
    const [m] = splitFeet(exercise([[{ ...hit(4, 'kick'), dots: 1 }, hit(8, 'snare'), rest(2)]])).measures
    expect(shape(m.voices[1]!)).toEqual(['4.:kick', '2:-', '8:-'])
  })

  it('copies the hands rhythm when a kick follows a broken tuplet', () => {
    const [m] = splitFeet(exercise([[triplet(8, 'snare'), hit(8, 'kick'), rest(4), rest(2)]])).measures
    expect(shape(m.voices[1]!)).toEqual(['8t3:-', '8:kick', '4:-', '2:-'])
  })

  it('copies the hands rhythm when a gap between kicks is not a plain value', () => {
    const [m] = splitFeet(exercise([[hit(8, 'kick'), triplet(8, 'snare'), hit(8, 'kick'), rest(4), rest(2)]])).measures
    expect(shape(m.voices[1]!)).toEqual(['8:kick', '8t3:-', '8:kick', '4:-', '2:-'])
  })

  it('keeps a bar that already has a feet voice', () => {
    const feet = [hit(4, 'kick'), rest(4), rest(2)]
    const [m] = splitFeet(exercise([[hit(1, 'snare')], feet])).measures
    expect(m.voices[1]).toBe(feet)
  })

  it('keeps every bar valid', () => {
    expect(validate(splitFeet(exercise([rockBeat()], [[hit(1, 'snare')]])))).toEqual([])
  })

  it('merges back to where it started', () => {
    const ex = exercise([rockBeat()])
    expect(mergeFeetIntoHands(splitFeet(ex)).measures[0].voices).toEqual(ex.measures[0].voices)
  })
})

describe('the voice mode of a document', () => {
  it('merges feet into the hands in single-voice mode', () => {
    const ex = exercise([[hit(4, 'snare'), rest(4), rest(2)], [hit(4, 'kick'), rest(4), rest(2)]])
    expect(toMode(ex, 'single').measures[0].voices).toHaveLength(1)
  })

  it('splits them out in separate mode', () => {
    expect(toMode(exercise([rockBeat()]), 'separate').measures[0].voices).toHaveLength(2)
  })
})

describe('fitFeet', () => {
  it('gives bars an empty feet voice a whole rest, and leaves the others', () => {
    const ex = exercise([[hit(1, 'snare')], []], [[hit(1, 'snare')], [hit(1, 'kick')]])
    const out = fitFeet(ex)
    expect(shape(out.measures[0].voices[1]!)).toEqual(['1:-'])
    expect(out.measures[0].voices[0]).toBe(ex.measures[0].voices[0])
    expect(out.measures[1].voices[1]).toBe(ex.measures[1].voices[1])
  })
})

describe('splitting a bar that already has a feet voice', () => {
  const straightKicks = () => [hit(8, 'kick'), hit(8, 'kick'), rest(4), rest(2)]
  const tripletHands = (...first: Instrument[]) => [triplet(8, 'snare', ...first), triplet(8, 'snare'), triplet(8, 'snare'), hit(4, 'snare', 'kick'), rest(2)]

  it('moves a kick in the hands to the feet voice', () => {
    const [m] = splitFeet(exercise([tripletHands('hihatPedal'), straightKicks()])).measures
    expect(shape(m.voices[0]).join()).not.toMatch(/kick|Pedal/)
    expect(shape(m.voices[1]!)).toEqual(['8:kick+hihatPedal', '8:kick', '4:kick', '2:-'])
  })

  it('leaves only a kick the feet rhythm cannot take in the hands, so none is lost', () => {
    const hands = [triplet(8, 'snare'), triplet(8, 'kick'), triplet(8, 'snare'), hit(4, 'snare', 'kick'), rest(2)]
    const [m] = splitFeet(exercise([hands, straightKicks()])).measures
    expect(shape(m.voices[0])).toEqual(['8t3:snare', '8t3:kick', '8t3:snare', '4:snare', '2:-'])
    expect(shape(m.voices[1]!)).toEqual(['8:kick', '8:kick', '4:kick', '2:-'])
  })

  it('keeps a feet voice of rests, and splitting again changes nothing', () => {
    const ex = exercise([[hit(1, 'snare')], [rest(4), { ...rest(2), dots: 1 }]])
    expect(shape(splitFeet(ex).measures[0].voices[1]!)).toEqual(['4:-', '2.:-'])
    const split = splitFeet(exercise([rockBeat()]))
    expect(splitFeet(split)).toEqual(split)
  })
})

describe('the music key', () => {
  it('is the same for any order of properties and for properties set to undefined', () => {
    const ex = exercise([[{ duration: 4, notes: [{ instrument: 'snare', accent: 'accent' }], dots: 1 }]])
    const other = exercise([[{ dots: 1, tuplet: undefined, notes: [{ accent: 'accent', instrument: 'snare' }], duration: 4 }]])
    expect(musicKey(other)).toBe(musicKey(ex))
  })

  it('is the same for any note order and for an empty feet voice', () => {
    const ex = exercise([rockBeat()])
    const reordered = exercise([rockBeat().map((b) => ({ ...b, notes: [...b.notes].reverse() }))])
    expect(musicKey(reordered)).toBe(musicKey(ex))
    expect(musicKey(exercise([rockBeat(), []]))).toBe(musicKey(ex))
  })

  it('differs when a feet value differs', () => {
    const a = exercise([[hit(1, 'snare')], [hit(4, 'kick'), rest(4), rest(2)]])
    const b = exercise([[hit(1, 'snare')], [hit(2, 'kick'), rest(2)]])
    expect(musicKey(a)).not.toBe(musicKey(b))
  })

  it('differs when a note differs', () => {
    const ex = exercise([rockBeat()])
    const other = exercise([[hit(8, 'snare'), ...rockBeat().slice(1)]])
    expect(musicKey(other)).not.toBe(musicKey(ex))
  })
})
