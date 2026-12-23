import { describe, expect, it } from 'vitest'
import { type Beat, type Duration, type Exercise, type Instrument, type Tuplet, validate } from '../../exercise/model'
import {
  addBar,
  applyRhythm,
  clearBar,
  type Cursor,
  deleteBar,
  deleteBeat,
  deleteWithAutofill,
  fitAll,
  insertRestBefore,
  newSheetExercise,
  normalize,
  next,
  overwriteRhythmAt,
  type Palette,
  prev,
  toggleInstrument,
  tupletGroup,
  updateNote,
  voiceOf,
} from '../sheet'

// --- builders ---------------------------------------------------------------

const rest = (duration: Duration, tuplet?: Tuplet): Beat => (tuplet ? { duration, tuplet, notes: [] } : { duration, notes: [] })
const hit = (duration: Duration, ...drums: Instrument[]): Beat => ({ duration, notes: drums.map((instrument) => ({ instrument })) })
const triplet = (duration: Duration, ...drums: Instrument[]): Beat => ({ ...hit(duration, ...drums), tuplet: { n: 3 } })

/** A 4/4 exercise with one bar per argument (hands voice only). */
const exercise = (...bars: Beat[][]): Exercise => ({
  id: 'test',
  title: 'Test',
  tempo: { start: 80 },
  timeSignature: { beats: 4, unit: 4 },
  measures: bars.map((beats) => ({ voices: [beats] })),
})

const at = (beat: number, measure = 0): Cursor => ({ measure, voice: 0, beat })
const value = (duration: Duration, more: Partial<Palette> = {}): Palette => ({ duration, dots: 0, ...more })
const bar = (ex: Exercise, measure = 0) => voiceOf(ex.measures[measure], 0)
/** Each beat as "duration[.][tN]:drums", e.g. "8t3:snare" or "4:-" for a quarter rest. */
const shape = (beats: Beat[]) =>
  beats.map(
    (b) =>
      `${b.duration}${b.dots ? '.' : ''}${b.tuplet ? `t${b.tuplet.n}` : ''}:${b.notes.map((n) => n.instrument).join('+') || '-'}`,
  )

const quarters = () => [hit(4, 'snare'), hit(4, 'snare'), hit(4, 'snare'), hit(4, 'snare')]

// --- 1. new, empty, cleared and reset bars ----------------------------------

describe('bars the editor creates', () => {
  it('a new exercise is valid without autofill', () => {
    expect(validate(newSheetExercise())).toEqual([])
  })

  it('an empty bar is all rests and valid without autofill', () => {
    const ex = addBar(exercise(quarters()), 0, false)
    expect(ex.measures).toHaveLength(2)
    expect(bar(ex, 1).every((b) => b.notes.length === 0)).toBe(true)
    expect(validate(ex)).toEqual([])
  })

  it('a cleared bar is all rests and valid without autofill', () => {
    const ex = clearBar(exercise(quarters()), 0)
    expect(shape(bar(ex))).toEqual(['1:-'])
    expect(validate(ex)).toEqual([])
  })

  it('deleting the last remaining bar resets it to rests instead', () => {
    const ex = deleteBar(exercise(quarters()), 0)
    expect(ex.measures).toHaveLength(1)
    expect(shape(bar(ex))).toEqual(['1:-'])
    expect(validate(ex)).toEqual([])
  })

  it('an empty bar in 3/4 is a valid rest bar too', () => {
    const ex = addBar({ ...exercise([hit(2, 'snare', 'kick'), rest(4)]), timeSignature: { beats: 3, unit: 4 } }, 0, false)
    expect(validate(ex)).toEqual([])
  })
})

// --- 2. overwrite -------------------------------------------------------------

describe('overwriting a beat with a new value (autofill)', () => {
  it('removes the following beats the new value covers completely', () => {
    const r = overwriteRhythmAt(exercise(quarters()), at(0), value(2))
    expect(shape(bar(r.ex))).toEqual(['2:snare', '4:snare', '4:snare'])
    expect(r.beat).toBe(0)
  })

  it('shortens the beat it covers partly, keeping its notes and their place in time', () => {
    const accented = { ...hit(4, 'kick'), sticking: 'R' as const, notes: [{ instrument: 'kick' as const, accent: 'accent' as const }] }
    const r = overwriteRhythmAt(exercise([hit(4, 'snare'), accented, hit(4, 'snare'), hit(4, 'kick')]), at(0), value(4, { dots: 1 }))
    expect(shape(bar(r.ex))).toEqual(['4.:snare', '8:kick', '4:snare', '4:kick'])
    expect(bar(r.ex)[1]).toEqual({ ...accented, duration: 8 })
  })

  it('removes covered beats and shortens the next one', () => {
    const r = overwriteRhythmAt(exercise([hit(4, 'snare'), hit(8, 'kick'), hit(4, 'tomHigh'), rest(8), hit(2, 'crash')]), at(0), value(2))
    expect(shape(bar(r.ex))).toEqual(['2:snare', '8:tomHigh', '8:-', '2:crash'])
  })

  it('writes a shortened note that no single value fits as the note and rests', () => {
    const r = overwriteRhythmAt(exercise([hit(4, 'snare'), hit(2, 'kick', 'hihat'), hit(4, 'snare')]), at(0), value(4, { dots: 1 }))
    expect(shape(bar(r.ex))).toEqual(['4.:snare', '4.:kick+hihat', '4:snare'])
    const r2 = overwriteRhythmAt(exercise([hit(8, 'snare'), hit(2, 'kick', 'hihat', 'snare'), rest(8), rest(4)]), at(0), value(8, { dots: 1 }))
    expect(shape(bar(r2.ex)).slice(0, 3)).toEqual(['8.:snare', '4.:kick+hihat+snare', '16:-'])
  })

  it('puts the rest for a shorter value right after the beat, so later notes keep their place', () => {
    const r = overwriteRhythmAt(exercise([hit(4, 'snare'), hit(4, 'kick'), hit(4, 'snare'), hit(4, 'kick')]), at(0), value(8))
    expect(shape(bar(r.ex))).toEqual(['8:snare', '8:-', '4:kick', '4:snare', '4:kick'])
    expect(validate(r.ex)).toEqual([])
  })

  it('writes a gap no single value fits as several rests', () => {
    const r = overwriteRhythmAt(exercise([{ ...hit(2, 'snare'), dots: 1 }, hit(4, 'kick')]), at(0), value(8))
    expect(shape(bar(r.ex))).toEqual(['8:snare', '2:-', '8:-', '4:kick'])
  })

  it('in a bar that is too long, shortening first takes away what is too much', () => {
    const over = overwriteRhythmAt(exercise([...quarters(), hit(4, 'kick')]), at(0), value(8))
    expect(shape(bar(over.ex))).toEqual(['8:snare', '4:snare', '4:snare', '4:snare', '4:kick'])
    const r = overwriteRhythmAt(exercise([hit(2, 'snare'), hit(2, 'kick'), hit(8, 'snare')]), at(0), value(4))
    expect(shape(bar(r.ex))).toEqual(['4:snare', '8:-', '2:kick', '8:snare'])
  })

  it('a longer value that covers a beat exactly leaves the tuplet group after it alone', () => {
    const ex = exercise([hit(4, 'snare'), hit(8, 'kick'), triplet(8, 'tomHigh'), triplet(8, 'tomHigh'), triplet(8, 'tomHigh'), rest(8), rest(4)])
    const r = overwriteRhythmAt(ex, at(0), value(4, { dots: 1 }))
    expect(shape(bar(r.ex))).toEqual(['4.:snare', '8t3:tomHigh', '8t3:tomHigh', '8t3:tomHigh', '8:-', '4:-'])
  })

  it('in a bar that is short, only the freed time becomes a rest', () => {
    const r = overwriteRhythmAt(exercise([hit(2, 'snare')]), at(0), value(4))
    expect(shape(bar(r.ex))).toEqual(['4:snare', '4:-'])
  })

  it('keeps a value that runs past the bar end, and the bar is flagged', () => {
    const r = overwriteRhythmAt(exercise(quarters()), at(3), value(2))
    expect(shape(bar(r.ex))).toEqual(['4:snare', '4:snare', '4:snare', '2:snare'])
    expect(validate(fitAll(r.ex))).toHaveLength(1)
  })
})

// --- 3. tuplet groups -----------------------------------------------------------

describe('tuplets', () => {
  const t3 = { n: 3 }

  it('choosing a tuplet starts a complete group of the beat and n−1 rests', () => {
    const r = overwriteRhythmAt(exercise(quarters()), at(0), value(8, { tuplet: t3 }))
    expect(shape(bar(r.ex))).toEqual(['8t3:snare', '8t3:-', '8t3:-', '4:snare', '4:snare', '4:snare'])
    expect(validate(r.ex)).toEqual([])
  })

  const group = () => exercise([triplet(8, 'snare'), triplet(8, 'snare'), triplet(8, 'snare'), rest(4), rest(2)])

  it('an edit with the same division stays inside the group', () => {
    const r = overwriteRhythmAt(group(), at(0), value(4, { tuplet: t3 }))
    expect(shape(bar(r.ex))).toEqual(['4t3:snare', '8t3:snare', '4:-', '2:-'])
  })

  it('a dotted triplet eighth is followed by a triplet-16th rest', () => {
    const r = overwriteRhythmAt(group(), at(0), value(8, { dots: 1, tuplet: t3 }))
    expect(shape(bar(r.ex))).toEqual(['8.t3:snare', '16t3:-', '8t3:snare', '4:-', '2:-'])
  })

  it('a dot on the last member of a group changes nothing', () => {
    const before = group()
    const r = overwriteRhythmAt(before, at(2), value(8, { dots: 1, tuplet: t3 }))
    expect(r.ex).toBe(before)
    expect(r.beat).toBe(2)
  })
})

// --- 4. leaving or changing a tuplet ----------------------------------------

describe('removing or changing a tuplet', () => {
  const group = () => exercise([triplet(8, 'snare'), triplet(8, 'tomHigh'), triplet(8, 'snare'), rest(4), rest(2)])

  it('removing it rebuilds the group from its start and returns that beat', () => {
    const r = overwriteRhythmAt(group(), at(1), value(8))
    expect(r.beat).toBe(0)
    expect(shape(bar(r.ex))).toEqual(['8:tomHigh', '8:-', '4:-', '2:-'])
  })

  it('changing the division rebuilds the group from its start too', () => {
    const r = overwriteRhythmAt(group(), at(2), value(16, { tuplet: { n: 5 } }))
    expect(r.beat).toBe(0)
    expect(shape(bar(r.ex))).toEqual(['16t5:snare', '16t5:-', '16t5:-', '16t5:-', '16t5:-', '4:-', '2:-'])
  })
})

// --- 5. plain value over a tuplet --------------------------------------------

describe('a plain value running over a tuplet group', () => {
  it('takes the whole group, never part of it', () => {
    const ex = exercise([hit(8, 'snare'), triplet(8, 'tomHigh'), triplet(8, 'tomHigh'), triplet(8, 'tomHigh'), rest(8), rest(2)])
    const r = overwriteRhythmAt(ex, at(0), value(4))
    expect(shape(bar(r.ex))).toEqual(['4:snare', '8:-', '8:-', '2:-'])
    expect(validate(r.ex)).toEqual([])
  })
})

// --- 6. delete with autofill --------------------------------------------------

describe('deleting a beat with autofill', () => {
  it('turns a note into a rest of the same length when the bar is not too long', () => {
    const r = deleteWithAutofill(exercise(quarters()), at(1))
    expect(shape(bar(r.ex))).toEqual(['4:snare', '4:-', '4:snare', '4:snare'])
    expect(r.beat).toBe(1)
  })

  it('removes a rest, so the gap is refilled at the end', () => {
    const r = deleteWithAutofill(exercise([hit(4, 'snare'), rest(8), hit(8, 'snare'), rest(2)]), at(1))
    expect(shape(fitAll(r.ex).measures[0].voices[0])).toEqual(['4:snare', '8:snare', '2:-', '8:-'])
  })

  it('removes a note in a bar that is too long', () => {
    const r = deleteWithAutofill(exercise([...quarters(), hit(4, 'tomHigh')]), at(4))
    expect(shape(bar(r.ex))).toEqual(['4:snare', '4:snare', '4:snare', '4:snare'])
    expect(r.beat).toBe(3)
  })

  it('removes tuplet rests together with their neighbouring tuplet rests', () => {
    const t3 = { n: 3 }
    const ex = exercise([rest(8, t3), rest(8, t3), rest(8, t3), hit(4, 'snare'), rest(2)])
    const r = deleteWithAutofill(ex, at(1))
    expect(shape(bar(r.ex))).toEqual(['4:snare', '2:-'])
    expect(r.beat).toBe(0)
  })

  it('keeps a tuplet rest while its group has notes', () => {
    const ex = exercise([triplet(8, 'snare'), rest(8, { n: 3 }), triplet(8, 'snare'), rest(4), rest(2)])
    expect(deleteWithAutofill(ex, at(1)).ex).toBe(ex)
  })

  it('removes only the group of rests it is in, not the one after it', () => {
    const t3 = { n: 3 }
    const ex = exercise([rest(8, t3), rest(8, t3), rest(8, t3), rest(8, t3), rest(8, t3), triplet(8, 'snare'), rest(2)])
    const r = deleteWithAutofill(ex, at(2))
    expect(shape(bar(r.ex))).toEqual(['8t3:-', '8t3:-', '8t3:snare', '2:-'])
    expect(r.beat).toBe(0)
  })

  it('does nothing at an append position', () => {
    const ex = exercise(quarters())
    expect(deleteWithAutofill(ex, at(4)).ex).toBe(ex)
  })
})

// --- 7. next ▶ -----------------------------------------------------------------

describe('next', () => {
  it('moves to the next beat when there is one', () => {
    const ex = exercise(quarters())
    expect(next(ex, at(1), value(4))).toEqual({ ex, c: at(2) })
  })

  it('appends a rest of the selected value while the bar has room', () => {
    const r = next(exercise([hit(4, 'snare')]), at(0), value(8))
    expect(r.c).toEqual(at(1))
    expect(shape(bar(r.ex))).toEqual(['4:snare', '8:-'])
  })

  it('moves on to the next bar when the bar is full, creating one if needed', () => {
    const r = next(exercise(quarters()), at(3), value(4))
    expect(r.c).toEqual(at(0, 1))
    expect(r.ex.measures).toHaveLength(2)
    expect(shape(bar(r.ex, 1))).toEqual(['4:-'])
  })

  it('moves into an existing next bar without adding one', () => {
    const r = next(exercise(quarters(), quarters()), at(3), value(4))
    expect(r.c).toEqual(at(0, 1))
    expect(r.ex.measures).toHaveLength(2)
  })

  it('continues in the hands when the next bar has no feet voice', () => {
    const ex: Exercise = { ...exercise([]), measures: [{ voices: [quarters(), quarters()] }, { voices: [quarters()] }] }
    expect(next(ex, { measure: 0, voice: 1, beat: 3 }, value(4))).toEqual({ ex, c: at(0, 1) })
  })

  it('moves on when the selected value no longer fits in the bar', () => {
    const r = next(exercise([hit(2, 'snare'), hit(4, 'snare')]), at(1), value(2))
    expect(r.c).toEqual(at(0, 1))
  })
})

// --- 8. last hand drum --------------------------------------------------------

describe('toggling drums', () => {
  const decorated = (): Exercise =>
    exercise([{ ...hit(4, 'snare', 'kick'), sticking: 'R', grace: 1, graceInstrument: 'snare', tremolo: 3 }, rest(4), rest(2)])

  it('toggling the last hand drum off clears sticking, grace and buzz', () => {
    const b = bar(toggleInstrument(decorated(), at(0), 'snare', value(4)))[0]
    expect(b.notes.map((n) => n.instrument)).toEqual(['kick'])
    expect(b).not.toHaveProperty('sticking')
    expect(b).not.toHaveProperty('grace')
    expect(b).not.toHaveProperty('graceInstrument')
    expect(b).not.toHaveProperty('tremolo')
  })

  it('keeps them while a hand drum is left', () => {
    const b = bar(toggleInstrument(decorated(), at(0), 'kick', value(4)))[0]
    expect(b).toMatchObject({ sticking: 'R', grace: 1, tremolo: 3 })
  })

  it('adds a drum to a rest, or creates the beat at an append position', () => {
    expect(shape(bar(toggleInstrument(exercise([rest(4)]), at(0), 'snare', value(8))))).toEqual(['4:snare'])
    expect(shape(bar(toggleInstrument(exercise([rest(4)]), at(1), 'snare', value(8))))).toEqual(['4:-', '8:snare'])
  })
})

// --- edges found by mutation testing ------------------------------------------

describe('tuplet edges', () => {
  const t3 = { n: 3 }

  it('tells adjacent groups of the same division apart', () => {
    const ex = exercise([triplet(8, 'snare'), triplet(8, 'snare'), triplet(8, 'snare'), triplet(8, 'tomHigh'), triplet(8, 'tomHigh'), triplet(8, 'tomHigh'), rest(2)])
    const r = overwriteRhythmAt(ex, at(4), value(8))
    expect(r.beat).toBe(3)
    expect(shape(bar(r.ex))).toEqual(['8t3:snare', '8t3:snare', '8t3:snare', '8:tomHigh', '8:-', '2:-'])
  })

  it('accepts a value that exactly fills the rest of its group', () => {
    const ex = exercise([hit(4, 'kick'), triplet(8, 'snare'), triplet(8, 'snare'), triplet(8, 'snare'), rest(2)])
    const r = overwriteRhythmAt(ex, at(2), value(4, { tuplet: t3 }))
    expect(shape(bar(r.ex))).toEqual(['4:kick', '8t3:snare', '4t3:snare', '2:-'])
  })

  it('rebuilding into a longer group consumes the beats after the old one', () => {
    const ex = exercise([hit(4, 'kick'), triplet(8, 'snare'), triplet(8, 'snare'), triplet(8, 'snare'), rest(4), rest(4)])
    const r = overwriteRhythmAt(ex, at(2), value(8, { tuplet: { n: 5 } }))
    expect(r.beat).toBe(1)
    expect(shape(bar(r.ex))).toEqual(['4:kick', '8t5:snare', '8t5:-', '8t5:-', '8t5:-', '8t5:-', '4:-'])
    expect(validate(r.ex)).toEqual([])
  })

  it('deleting a tuplet note in a too-long bar keeps its group whole; the next delete removes the group', () => {
    const ex = exercise([triplet(8, 'snare'), rest(8, t3), rest(8, t3), ...quarters()])
    const r = deleteWithAutofill(ex, at(0))
    expect(shape(bar(r.ex))).toEqual(['8t3:-', '8t3:-', '8t3:-', '4:snare', '4:snare', '4:snare', '4:snare'])
    expect(shape(bar(deleteWithAutofill(r.ex, at(0)).ex))).toEqual(['4:snare', '4:snare', '4:snare', '4:snare'])
  })

  it('tells shuffle beats apart: each long-short pair is a group', () => {
    const ex = exercise([triplet(4, 'hihat', 'kick'), triplet(8, 'hihat'), triplet(4, 'hihat', 'snare'), triplet(8, 'hihat'), rest(2)])
    const r = overwriteRhythmAt(ex, at(2), value(4))
    expect(r.beat).toBe(2)
    expect(shape(bar(r.ex))).toEqual(['4t3:hihat+kick', '8t3:hihat', '4:hihat+snare', '2:-'])
  })

  it('a quintuplet with a longer first value ends with its beat', () => {
    const q = (duration: Duration): Beat => ({ ...hit(duration, 'snare'), tuplet: { n: 5 } })
    const beats = [q(8), q(16), q(16), q(16), q(16), q(16), q(16), q(16), q(16)]
    expect(tupletGroup(beats, 0)).toMatchObject({ from: 0, to: 3 })
    expect(tupletGroup(beats, 4)).toMatchObject({ from: 4, to: 8 })
  })

  it('splits an eighth triplet into sixteenths without ending its group early', () => {
    const beats = [triplet(8, 'snare'), triplet(16, 'snare'), triplet(16, 'snare'), triplet(8, 'snare')]
    expect(tupletGroup(beats, 3)).toMatchObject({ from: 0, to: 3 })
  })

  it.each([8, 4] as const)('a member of a %s-note triplet made shorter can be made longer again', (d) => {
    const ex = exercise([triplet(d, 'snare'), triplet(d, 'tomHigh'), triplet(d, 'kick'), rest(2)])
    const half = (d * 2) as Duration
    const r = overwriteRhythmAt(ex, at(1), value(half, { tuplet: t3 }))
    expect(shape(bar(r.ex))).toEqual([`${d}t3:snare`, `${half}t3:tomHigh`, `${half}t3:-`, `${d}t3:kick`, '2:-'])
    expect(bar(overwriteRhythmAt(r.ex, at(1), value(d, { tuplet: t3 })).ex)).toEqual(bar(ex))
  })

  it('starting a tuplet drops the dot', () => {
    const r = overwriteRhythmAt(exercise([{ ...hit(4, 'snare'), dots: 1 }, rest(8), rest(2)]), at(0), value(4, { dots: 1, tuplet: t3 }))
    expect(shape(bar(r.ex))).toEqual(['4t3:snare', '4t3:-', '4t3:-', '2:-'])
  })

  it('fitting completes a group the bar ends in', () => {
    expect(shape(bar(fitAll(exercise([rest(1, t3)]))))).toEqual(['1t3:-', '2t3:-'])
    const long = fitAll(exercise([rest(8, t3), { ...rest(8, t3), dots: 1 }, rest(8, t3), rest(16, t3)]))
    expect(validate(long)).toEqual([])
    expect(shape(bar(fitAll(exercise([rest(8, t3)]))))).toEqual(['8t3:-', '8t3:-', '8t3:-', '2.:-'])
    expect(shape(bar(fitAll(exercise([rest(4), rest(8, t3), rest(4, t3)]))))).toEqual(['4:-', '8t3:-', '4t3:-', '2:-'])
  })
})

describe('more edges', () => {
  it('deleting a bar removes that bar', () => {
    const ex = deleteBar(exercise([hit(1, 'kick')], [hit(1, 'snare')], [hit(1, 'tomHigh')]), 1)
    expect(ex.measures.map((m) => shape(m.voices[0]))).toEqual([['1:kick'], ['1:tomHigh']])
  })

  it('appends when the selected value exactly fills the bar', () => {
    const r = next(exercise([hit(2, 'snare'), hit(4, 'snare')]), at(1), value(4))
    expect(r.c).toEqual(at(2))
  })

  it('adds a second drum to a beat as a chord', () => {
    expect(shape(bar(toggleInstrument(exercise([hit(4, 'snare')]), at(0), 'kick', value(4))))).toEqual(['4:snare+kick'])
  })

  it('editing the hands leaves the feet voice alone', () => {
    const feet = [hit(4, 'kick'), rest(4), rest(2)]
    const ex: Exercise = { ...exercise([]), measures: [{ voices: [[hit(1, 'snare')], feet] }] }
    expect(toggleInstrument(ex, at(0), 'tomHigh', value(4)).measures[0].voices[1]).toEqual(feet)
  })

  it('fitting leaves a full bar untouched and fills a short feet voice', () => {
    const full = quarters()
    const ex: Exercise = { ...exercise([]), measures: [{ voices: [full, [hit(2, 'kick')]] }] }
    const out = fitAll(ex).measures[0]
    expect(out.voices[0]).toBe(full)
    expect(shape(out.voices[1]!)).toEqual(['2:kick', '2:-'])
  })
})

describe('editing without autofill', () => {
  it('setting a value changes only the cursor beat', () => {
    expect(shape(bar(applyRhythm(exercise(quarters()), at(1), value(8, { dots: 1 }))))).toEqual(['4:snare', '8.:snare', '4:snare', '4:snare'])
  })

  it('setting a plain value clears the dot and the tuplet', () => {
    expect(shape(bar(applyRhythm(exercise([{ ...triplet(8, 'snare'), dots: 1 }]), at(0), value(4))))).toEqual(['4:snare'])
  })

  it('setting a tuplet value keeps the tuplet', () => {
    expect(shape(bar(applyRhythm(exercise([hit(4, 'snare')]), at(0), value(8, { tuplet: { n: 3 } }))))).toEqual(['8t3:snare'])
  })

  it('delete removes the beat', () => {
    expect(shape(bar(deleteBeat(exercise(quarters()), at(0))))).toHaveLength(3)
  })

  it('insert before puts a rest of the selected value before the cursor beat', () => {
    expect(shape(bar(insertRestBefore(exercise([hit(4, 'snare')]), at(0), value(8))))).toEqual(['8:-', '4:snare'])
    expect(shape(bar(insertRestBefore(exercise([hit(4, 'snare'), hit(4, 'kick')]), at(1), value(8))))).toEqual(['4:snare', '8:-', '4:kick'])
  })

  it('updates one note of a chord', () => {
    const ex = updateNote(exercise([hit(4, 'snare', 'kick')]), at(0), 'snare', (n) => ({ ...n, accent: 'accent' }))
    expect(bar(ex)[0].notes).toEqual([{ instrument: 'snare', accent: 'accent' }, { instrument: 'kick' }])
  })
})

describe('prev', () => {
  const ex = () => exercise([hit(2, 'snare'), hit(2, 'snare')], quarters())

  it('moves to the previous beat', () => {
    expect(prev(ex(), at(2, 1))).toEqual(at(1, 1))
    expect(prev(ex(), at(1, 1))).toEqual(at(0, 1))
  })

  it('moves to the last beat of the previous bar', () => {
    expect(prev(ex(), at(0, 1))).toEqual(at(1, 0))
  })

  it('goes to the last hands beat when the previous bar has no feet voice', () => {
    const e: Exercise = { ...ex(), measures: [ex().measures[0], { voices: [quarters(), quarters()] }] }
    expect(prev(e, { measure: 1, voice: 1, beat: 0 })).toEqual(at(1, 0))
  })

  it('stays at the very first beat', () => {
    expect(prev(ex(), at(0))).toEqual(at(0))
  })

  it('lands on beat 0 of an empty previous bar', () => {
    expect(prev(exercise([], quarters()), at(0, 1))).toEqual(at(0, 0))
  })
})

describe('normalize', () => {
  it('drops empty feet voices when no bar uses the feet', () => {
    const ex: Exercise = { ...exercise([]), measures: [{ voices: [quarters(), []] }] }
    expect(normalize(ex).measures[0].voices.map(shape)).toEqual([shape(quarters())])
  })

  it('gives every bar both voices when any bar uses the feet', () => {
    const ex: Exercise = { ...exercise([]), measures: [{ voices: [quarters()] }, { voices: [quarters(), [hit(1, 'kick')]] }] }
    expect(normalize(ex).measures.map((m) => m.voices.map(shape))).toEqual([
      [shape(quarters()), []],
      [shape(quarters()), ['1:kick']],
    ])
  })
})
