import { describe, expect, it } from 'vitest'
import { defaultExercises } from '../../exercise/defaults'
import { type Beat, type Duration, type Dynamic, type Exercise, type Instrument, MAX_BEATS, MAX_PLAYS, type Measure, type Note, TPQ } from '../../exercise/model'
import { mergeFeetIntoHands } from '../../exercise/toAlphaTex'
import { ODD_EXERCISES } from '../../test/oddNumbers'
import { barsBetween, clicksOf, leadOf, MOST_BARS, placeAt, secondsOf, type Stroke, strokesBetween, ticksOf, type Timeline, timeline } from '../timeline'

const EIGHTH = TPQ / 2
const BAR = 4 * TPQ

const rest = (duration: Duration): Beat => ({ duration, notes: [] })
const hit = (duration: Duration, ...drums: Instrument[]): Beat => ({ duration, notes: drums.map((instrument) => ({ instrument })) })
const snare = (mods: Omit<Note, 'instrument'> = {}): Beat => ({ duration: 4, notes: [{ instrument: 'snare', ...mods }] })
const times = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i))

const exercise = (measures: Measure[], more: Partial<Exercise> = {}): Exercise => ({ id: 'test', title: 'Test', tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures, ...more })
const oneBar = (hands: Beat[], feet?: Beat[]) => exercise([{ voices: feet ? [hands, feet] : [hands] }])

const all = (t: Timeline) => strokesBetween(t, 0, t.ticks)
const strokesOf = (ex: Exercise) => all(timeline(ex))
/** The strokes that are no grace notes. */
const onTheBeat = (strokes: Stroke[]) => strokes.filter((s) => s.before === 0)
const graceNotes = (strokes: Stroke[]) => strokes.filter((s) => s.before > 0)
const places = (strokes: Stroke[]) => strokes.map((s) => [s.tick, s.drum])
const velocities = (strokes: Stroke[]) => strokes.map((s) => s.velocity)

describe('the length of a bar (rule T1)', () => {
  it('cuts what is beyond the bar line, and starts the next bar on time', () => {
    const t = timeline(exercise([{ voices: [times(6, () => hit(4, 'snare'))] }, { voices: [[hit(1, 'crash')]] }]))
    expect(places(all(t))).toEqual([[0, 'snare'], [TPQ, 'snare'], [2 * TPQ, 'snare'], [3 * TPQ, 'snare'], [BAR, 'crash']])
    expect(t.ticks).toBe(2 * BAR)
  })

  it('cuts a roll at the bar line', () => {
    expect(strokesOf(oneBar([rest(2), rest(4), { ...hit(1, 'snare'), tremolo: 1 }])).map((s) => s.tick)).toEqual([3 * TPQ, 3 * TPQ + EIGHTH])
  })

  it('is silent where notes are missing', () => {
    const t = timeline(exercise([{ voices: [[hit(4, 'snare')]] }, { voices: [[], []] }, { voices: [[hit(4, 'crash')]] }]))
    expect(places(all(t))).toEqual([[0, 'snare'], [2 * BAR, 'crash']])
    expect(t.ticks).toBe(3 * BAR)
  })

  it('follows a time signature until the next one', () => {
    const t = timeline(exercise([{ voices: [[]] }, { timeSignature: { beats: 7, unit: 8 }, voices: [[]] }, { voices: [[]] }]))
    expect(t.bars.map((b) => [b.start, b.ticks])).toEqual([[0, BAR], [BAR, 7 * EIGHTH], [BAR + 7 * EIGHTH, 7 * EIGHTH]])
  })

  it('has room for the most beats a bar can have', () => {
    const t = timeline(exercise([{ voices: [times(MAX_BEATS + 1, () => hit(4, 'snare'))] }], { timeSignature: { beats: MAX_BEATS, unit: 4 } }))
    expect(all(t)).toHaveLength(MAX_BEATS)
    expect(t.ticks).toBe(MAX_BEATS * TPQ)
  })

  it('keeps the note after a tuplet on the beat, and cuts one after a full bar of a tuplet that has no whole ticks', () => {
    const eleven = times(11, (): Beat => ({ ...hit(8, 'snare'), tuplet: { n: 11 } }))
    expect(strokesOf(oneBar([...eleven, hit(8, 'crash')])).map((s) => s.drum)).toEqual(times(11, () => 'snare'))
    const seven = times(7, (): Beat => ({ ...hit(16, 'snare'), tuplet: { n: 7 } }))
    expect(strokesOf(oneBar([...seven, hit(4, 'crash')])).at(-1)).toMatchObject({ drum: 'crash', tick: TPQ })
  })
})

describe('repeats (rule T2)', () => {
  const START = { repeatStart: true }
  const END = { repeatEnd: 2 }
  /** The bars in the order they are played, counted from 1 as on the sheet. */
  const order = (...signs: Array<Partial<Measure>>) => timeline(exercise(signs.map((sign) => ({ voices: [[]], ...sign })))).bars.map((b) => b.measure + 1)

  it('plays a repeat as often as written', () => {
    expect(order({}, START, { repeatEnd: 3 }, {})).toEqual([1, 2, 3, 2, 3, 2, 3, 4])
    expect(order({ ...START, repeatEnd: 4 })).toEqual([1, 1, 1, 1])
    expect(order({ ...START, repeatEnd: 1 }, {})).toEqual([1, 2])
  })

  it('goes back to the first bar from a repeat end without a start', () => {
    expect(order({}, END, {})).toEqual([1, 2, 1, 2, 3])
  })

  it('goes back to the bar after the last closed repeat', () => {
    expect(order({}, END, {}, END)).toEqual([1, 2, 1, 2, 3, 4, 3, 4])
    expect(order({}, START, END, {}, END)).toEqual([1, 2, 3, 2, 3, 4, 5, 4, 5])
  })

  it('plays a repeat within a repeat anew on each pass', () => {
    expect(order(START, START, END, END, {})).toEqual([1, 2, 3, 2, 3, 4, 1, 2, 3, 2, 3, 4, 5])
  })

  it('plays a start without an end once', () => {
    expect(order({}, START, {})).toEqual([1, 2, 3])
    expect(order(START, {}, START, END)).toEqual([1, 2, 3, 4, 3, 4])
  })

  it('has the strokes of a bar each time it is played', () => {
    expect(places(strokesOf(exercise([{ ...START, ...END, voices: [[hit(4, 'snare')]] }])))).toEqual([[0, 'snare'], [BAR, 'snare']])
  })

  it('lists only the strokes that are asked for, also far into the most plays there can be', () => {
    const t = timeline(exercise([{ ...START, repeatEnd: MAX_PLAYS, voices: [times(16, () => hit(16, 'snare'))] }]))
    expect(t.bars).toHaveLength(MAX_PLAYS)
    expect(places(strokesBetween(t, 998 * BAR + TPQ / 4, 998 * BAR + (3 * TPQ) / 4))).toEqual([[998 * BAR + TPQ / 4, 'snare'], [998 * BAR + TPQ / 2, 'snare']])
  })

  it('ends after so many bars when repeats within repeats would never', () => {
    const most = { repeatEnd: MAX_PLAYS }
    expect(order(START, START, START, most, most, most)).toHaveLength(MOST_BARS)
  })
})

describe('velocities (rule T3)', () => {
  it('has one for each articulation', () => {
    expect(velocities(strokesOf(oneBar([snare({ ghost: true }), snare(), snare({ accent: 'accent' }), snare({ accent: 'marcato' })])))).toEqual([40, 90, 115, 127])
  })

  const under = (dynamic: Dynamic, mods: Omit<Note, 'instrument'> = {}) => strokesOf(oneBar([{ ...snare(mods), dynamic }]))[0].velocity

  it('gets louder from ppp to fff, with mf as without a dynamic', () => {
    const louder = (['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'] as const).map((d) => under(d))
    expect(louder).toEqual([...new Set(louder)].toSorted((a, b) => a - b))
    expect(under('mf')).toBe(90)
  })

  it('stays within 1 and 127, and an accent stays louder than a normal note', () => {
    expect(under('fff', { accent: 'marcato' })).toBe(127)
    expect(under('fff', { accent: 'accent' })).toBeGreaterThan(under('fff'))
    expect(under('ppp', { ghost: true })).toBeGreaterThanOrEqual(1)
  })

  it('keeps a dynamic until the next one in the same voice', () => {
    const t = timeline(
      exercise([
        { voices: [[{ ...hit(2, 'snare'), dynamic: 'p' }, hit(2, 'snare')], [hit(1, 'kick')]] },
        { voices: [[hit(2, 'snare'), { ...hit(2, 'snare'), dynamic: 'mf' }], [{ ...hit(1, 'kick'), dynamic: 'mp' }]] },
      ]),
    )
    const of = (drum: Instrument) => velocities(all(t).filter((s) => s.drum === drum))
    expect(of('snare')).toEqual([54, 54, 54, 90])
    expect(of('kick')).toEqual([90, 72])
  })

  it('goes by the order the bars are written, not played', () => {
    const t = timeline(exercise([{ repeatStart: true, voices: [[hit(1, 'snare')]] }, { repeatEnd: 2, voices: [[{ ...hit(1, 'snare'), dynamic: 'p' }]] }]))
    expect(velocities(all(t))).toEqual([90, 54, 90, 54])
  })

  it('takes a dynamic from a rest too', () => {
    expect(velocities(strokesOf(oneBar([{ ...rest(4), dynamic: 'p' }, snare()])))).toEqual([54])
  })
})

describe('grace notes (rule T4)', () => {
  it.each([[1, [0.03]], [2, [0.06, 0.03]], [3, [0.09, 0.06, 0.03]]] as const)('puts %i of them 30 ms apart before the beat', (grace, before) => {
    const strokes = strokesOf(oneBar([rest(4), { ...snare({ accent: 'accent' }), grace }]))
    expect(strokes.map((s) => s.tick)).toEqual(times(grace + 1, () => TPQ))
    expect(graceNotes(strokes).map((s) => leadOf(s, 100))).toEqual(before.map((s) => expect.closeTo(s)))
    expect(velocities(strokes)).toEqual([...times(grace, () => 69), 115])
  })

  it('keeps their distance at every tempo that leaves the room', () => {
    const [flam] = strokesOf(oneBar([rest(4), { ...snare(), grace: 1 }]))
    expect([20, 60, 300].map((bpm) => leadOf(flam, bpm))).toEqual(times(3, () => expect.closeTo(0.03)))
  })

  it('moves them closer together, evenly, where the stroke before is near', () => {
    // A thirty-second at 150 BPM is 50 ms: room for three strokes and four distances of 12.5 ms.
    const ruff = graceNotes(strokesOf(oneBar([hit(32, 'snare'), { ...hit(32, 'snare'), grace: 3 }])))
    expect(ruff.map((s) => leadOf(s, 150))).toEqual([0.0375, 0.025, 0.0125].map((s) => expect.closeTo(s)))
  })

  it('finds the stroke before in the bar that was played before, and for the first bar in the last', () => {
    const last = [rest(2), rest(4), rest(8), rest(16), rest(32), hit(32, 'snare')]
    const flam = { ...hit(4, 'snare'), grace: 1 } as const
    const near = graceNotes(strokesOf(exercise([{ voices: [last] }, { voices: [[flam]] }])))
    expect(leadOf(near[0], 150)).toBeCloseTo(0.025)
    const looped = graceNotes(strokesOf(exercise([{ voices: [[flam]] }, { voices: [last] }])))
    expect(leadOf(looped[0], 150)).toBeCloseTo(0.025)
  })

  it('has all the room when nothing else is played', () => {
    expect(leadOf(strokesOf(exercise([{ voices: [[{ ...hit(16, 'snare'), grace: 3 }]] }], { timeSignature: { beats: 1, unit: 2 } }))[0], 300)).toBeCloseTo(0.09)
  })

  it('does not take the feet for the stroke before a hand', () => {
    const strokes = strokesOf(oneBar([rest(32), { ...hit(32, 'snare'), grace: 1 }], [hit(4, 'kick')]))
    expect(leadOf(graceNotes(strokes)[0], 150)).toBeCloseTo(0.03)
  })

  it('plays them on the grace instrument, or on the drum the notation shows', () => {
    const drumOf = (beat: Beat) => graceNotes(strokesOf(oneBar([beat])))[0].drum
    expect(drumOf({ ...hit(4, 'kick', 'snare', 'hihat'), grace: 1 })).toBe('snare')
    expect(drumOf({ ...hit(4, 'kick', 'snare'), grace: 1, graceInstrument: 'tomHigh' })).toBe('tomHigh')
    expect(drumOf({ ...hit(4, 'kick'), grace: 1 })).toBe('kick')
  })

  it('takes the velocity of the note on the same drum', () => {
    const beat: Beat = { duration: 4, grace: 1, graceInstrument: 'snare', notes: [{ instrument: 'hihat' }, { instrument: 'snare', accent: 'accent' }] }
    expect(graceNotes(strokesOf(oneBar([beat])))[0].velocity).toBe(69)
  })

  it('has none before a rest', () => {
    expect(strokesOf(oneBar([{ ...rest(4), grace: 2 }]))).toEqual([])
  })
})

describe('rolls (rule T5)', () => {
  const roll = (beat: Beat) => strokesOf(oneBar([beat])).map((s) => s.tick)

  it.each([[1, 8], [2, 16], [3, 32]] as const)('fills a half note with strokes of tremolo %i', (tremolo, value) => {
    const step = (4 * TPQ) / value
    expect(roll({ ...hit(2, 'snare'), tremolo })).toEqual(times(value / 2, (i) => i * step))
  })

  it('takes the strokes as written on a dotted value and on a short one', () => {
    expect(roll({ ...hit(4, 'snare'), dots: 1, tremolo: 1 })).toEqual([0, EIGHTH, 2 * EIGHTH])
    expect(roll({ ...hit(16, 'snare'), tremolo: 1 })).toEqual([0])
  })

  it('plays the strokes of a tuplet in the time of the tuplet', () => {
    expect(roll({ ...hit(4, 'snare'), tuplet: { n: 3 }, tremolo: 1 })).toEqual([0, 1120])
  })

  it('repeats only the drums played by hand', () => {
    expect(places(strokesOf(oneBar([{ ...hit(4, 'kick', 'snare'), tremolo: 1 }])))).toEqual([[0, 'kick'], [0, 'snare'], [EIGHTH, 'snare']])
    expect(places(strokesOf(oneBar([], [{ ...hit(4, 'kick'), tremolo: 3 }])))).toEqual([[0, 'kick']])
  })

  it('has its grace notes once, before the first stroke', () => {
    expect(graceNotes(strokesOf(oneBar([{ ...hit(4, 'snare'), tremolo: 2, grace: 1 }]))).map((s) => s.tick)).toEqual([0])
  })
})

describe('hands and feet (rule T6)', () => {
  const ex = oneBar([{ ...hit(4, 'hihat', 'kick'), grace: 1 }, hit(4, 'snare')], [rest(4), hit(4, 'hihatPedal')])
  const drums = (parts: { hands: boolean; feet: boolean }) => all(timeline(ex, parts)).map((s) => s.drum)

  it('leaves out either, by the drum and not by the voice it is written in', () => {
    expect(drums({ hands: true, feet: false })).toEqual(['hihat', 'hihat', 'snare'])
    expect(drums({ hands: false, feet: true })).toEqual(['kick', 'hihatPedal'])
    expect(drums({ hands: false, feet: false })).toEqual([])
  })

  it('keeps the bars, and names the drums that are left', () => {
    const t = timeline(ex, { hands: false, feet: true })
    expect(t.bars).toEqual(timeline(ex).bars)
    expect(t.drums).toEqual(['kick', 'hihatPedal'])
  })

  it('hits a drum once that both voices have at the same time, as loud as the louder one', () => {
    const strokes = strokesOf(oneBar([{ duration: 4, notes: [{ instrument: 'kick', accent: 'accent' }] }], [hit(4, 'kick')]))
    expect(strokes).toMatchObject([{ drum: 'kick', velocity: 115 }])
  })
})

describe('clicks (rule T7)', () => {
  const barsOf = (beats: number, unit: 2 | 4 | 8 | 16) => timeline(exercise([{ voices: [[]] }], { timeSignature: { beats, unit } })).bars

  it("has one for each beat of the signature's unit", () => {
    expect(clicksOf(barsOf(6, 8), { accents: [], subdivision: 1 }).map((c) => c.tick)).toEqual(times(6, (i) => i * EIGHTH))
  })

  it("has the metronome's accents where their number fits the bar, or else an accent on one", () => {
    const levels = (beats: number) => clicksOf(barsOf(beats, 4), { accents: [1, 0, 2], subdivision: 1 }).map((c) => c.level)
    expect(levels(3)).toEqual([1, 0, 2])
    expect(levels(4)).toEqual([2, 1, 1, 1])
  })

  it("has the metronome's subdivision", () => {
    expect(clicksOf(barsOf(2, 4), { accents: [2, 1], subdivision: 3 })).toEqual([
      { tick: 0, level: 2 }, { tick: 1120, level: 'sub' }, { tick: 2240, level: 'sub' },
      { tick: TPQ, level: 1 }, { tick: TPQ + 1120, level: 'sub' }, { tick: TPQ + 2240, level: 'sub' },
    ])
  })

  it('goes on from bar to bar through a change of time signature', () => {
    const { bars } = timeline(exercise([{ timeSignature: { beats: 1, unit: 4 }, voices: [[]] }, { timeSignature: { beats: 2, unit: 8 }, voices: [[]] }]))
    expect(clicksOf(bars, { accents: [], subdivision: 1 })).toEqual([{ tick: 0, level: 2 }, { tick: TPQ, level: 2 }, { tick: TPQ + EIGHTH, level: 1 }])
  })
})

describe('places and times', () => {
  const t = timeline(exercise([{ repeatStart: true, repeatEnd: 2, voices: [[]] }, { voices: [[]] }]))

  it('finds the bars that are played between two ticks, also in part', () => {
    expect(barsBetween(t, 0, BAR)).toEqual([t.bars[0]])
    expect(barsBetween(t, BAR - 1, BAR + 1)).toEqual([t.bars[0], t.bars[1]])
    expect(barsBetween(t, 3 * BAR, 9 * BAR)).toEqual([])
  })

  it('finds the bar that is played at a tick, and where in it', () => {
    expect(placeAt(t, 0)).toMatchObject({ measure: 0, tickInBar: 0 })
    expect(placeAt(t, BAR + 5)).toEqual({ bar: t.bars[1], measure: 0, tickInBar: 5 })
    expect(placeAt(t, 2 * BAR)).toMatchObject({ measure: 1, tickInBar: 0 })
  })

  it('stays at the start before it, and at the end after it', () => {
    expect(placeAt(t, -TPQ)).toMatchObject({ measure: 0, tickInBar: 0 })
    expect(placeAt(t, 9 * BAR)).toMatchObject({ measure: 1, tickInBar: BAR })
  })

  it('counts quarter notes for the tempo, both ways', () => {
    expect(secondsOf(BAR, 120)).toBe(2)
    expect(ticksOf(2, 120)).toBe(BAR)
  })
})

describe('an exercise with little or odd in it (rule T8)', () => {
  it('copes with one without bars', () => {
    const t = timeline(exercise([]))
    expect(t).toMatchObject({ bars: [], ticks: 0, drums: [] })
    expect(all(t)).toEqual([])
    expect(clicksOf(t.bars, { accents: [2], subdivision: 1 })).toEqual([])
    expect(placeAt(t, 0)).toBeUndefined()
  })

  it.each(ODD_EXERCISES)('comes to an end with %s', (_name, ex) => {
    const t = timeline(ex)
    expect(all(t).every((s) => s.tick >= 0 && s.tick < t.ticks)).toBe(true)
    expect(clicksOf(t.bars, { accents: [], subdivision: 4 }).length).toBeLessThan(1000)
  })
})

describe('the exercises that ship with the app', () => {
  const MARKS: Record<number, string> = { 40: 'o', 90: 'x', 115: 'X' }
  /** One bar as drum tablature, `steps` characters long: o ghost, x normal, X accent. */
  const tab = (t: Timeline, bar: number, steps: number) => {
    const { start, ticks } = t.bars[bar]
    const lines: Partial<Record<Instrument, string>> = {}
    for (const { tick, drum, velocity } of onTheBeat(strokesBetween(t, start, start + ticks))) {
      const step = ((tick - start) * steps) / ticks
      expect(Number.isInteger(step)).toBe(true)
      const line = [...(lines[drum] ?? '-'.repeat(steps))]
      line[step] = MARKS[velocity]
      lines[drum] = line.join('')
    }
    return lines
  }

  const rock = { hihat: 'x-x-x-x-x-x-x-x-', snare: '----x-------x---', kick: 'x-------x-------' }
  /** Written down from the notation: the length of a bar, which bars are played, each written bar's tablature, and its grace notes. */
  const NOTATION: Record<string, { ticks: number; played: number[]; bars: Array<Partial<Record<Instrument, string>>>; grace?: number[] }> = {
    'rock-8ths': { ticks: BAR, played: [0, 0, 0, 0], bars: [rock] },
    'ghost-groove': { ticks: BAR, played: [0, 0, 0, 0], bars: [{ hihat: 'x-x-x-x-x-x-x-x-', snare: '----X--o-o--X---', kick: 'x-x-------x-----' }] },
    shuffle: { ticks: BAR, played: [0, 0, 0, 0], bars: [{ hihat: 'x-xx-xx-xx-x', snare: '---x-----x--', kick: 'x-----x-----' }] },
    'six-eight': { ticks: 3 * TPQ, played: [0, 0, 0, 0], bars: [{ hihat: 'xxxxxx', snare: '---x--', kick: 'x-----' }] },
    paradiddle: { ticks: BAR, played: [0, 0, 0, 0], bars: [{ snare: 'XxxxXxxxXxxxXxxx' }] },
    'flam-accent': { ticks: BAR, played: [0, 0, 0, 0], bars: [{ snare: 'XxxXxxXxxXxx' }], grace: [0, TPQ, 2 * TPQ, 3 * TPQ] },
    'drag-buzz': { ticks: BAR, played: [0, 1, 0, 1, 0, 1, 0, 1], bars: [{ snare: 'XxXxXxXx' }, { snare: 'x'.repeat(32) }], grace: [0, 0, TPQ, TPQ, 2 * TPQ, 2 * TPQ, 3 * TPQ, 3 * TPQ] },
    'triplet-fill': {
      ticks: BAR,
      played: [0, 1],
      bars: [
        rock,
        {
          snare: 'xxx---------X-----------',
          tomHigh: '---xxx------------------',
          tomMid: '------xxx---------------',
          tomFloor: '---------xxx---X--------',
          crash: '------------------X-----',
          kick: '------------------x-----',
        },
      ],
    },
  }

  it('are all written down here', () => {
    expect(Object.keys(NOTATION)).toEqual(defaultExercises.map((ex) => ex.id))
  })

  it.each(defaultExercises.map((ex) => [ex.id, ex] as const))('%s has the strokes its notation says', (id, ex) => {
    const said = NOTATION[id]
    const t = timeline(ex)
    expect(t.bars.map((b) => b.measure)).toEqual(said.played)
    expect(t.bars.every((b) => b.ticks === said.ticks)).toBe(true)
    said.played.forEach((measure, i) => expect(tab(t, i, Object.values(said.bars[measure])[0].length)).toEqual(said.bars[measure]))
    const grace = graceNotes(strokesBetween(t, 0, t.bars[0].ticks))
    expect(grace.map((s) => s.tick)).toEqual(said.grace ?? [])
    expect(grace.every((s) => s.drum === 'snare' && s.velocity === 69)).toBe(true)
  })

  it.each(defaultExercises.map((ex) => [ex.id, ex] as const))('%s sounds the same with the feet on the stems of the hands', (_id, ex) => {
    const sorted = (strokes: Stroke[]) => strokes.map((s) => `${s.tick} ${s.before} ${s.drum} ${s.velocity}`).toSorted()
    expect(sorted(strokesOf(mergeFeetIntoHands(ex)))).toEqual(sorted(strokesOf(ex)))
  })
})
