import { describe, expect, it } from 'vitest'
import { initEditor, TUPLET_DIVISIONS } from '../../editor/editorState'
import { newSheetExercise, normalize } from '../../editor/sheet'
import { defaultExercises } from '../../exercise/defaults'
import { type Beat, type Exercise, MAX_BEATS, MAX_PLAYS, MAX_TUPLET, type Measure, type Note } from '../../exercise/model'
import { toAlphaTex } from '../../exercise/toAlphaTex'
import { parseContent } from '../content'

// Rule D10: every kind of record has a parser, and what does not pass it is not shown. A parser checks
// what the app needs in order to show the record without failing, so each test here breaks one thing.

/** An exercise that uses every field there is. */
const note: Note = { instrument: 'snare', accent: 'accent', ghost: false, staccato: true }
const beat: Beat = {
  duration: 8,
  dots: 1,
  tuplet: { n: 3, in: 2 },
  notes: [note],
  grace: 1,
  graceInstrument: 'snare',
  tremolo: 2,
  sticking: 'RL',
  dynamic: 'mf',
  text: 'push',
}
const measure: Measure = { timeSignature: { beats: 6, unit: 8 }, repeatStart: true, repeatEnd: 2, voices: [[beat], [{ duration: 4, notes: [] }]] }
const exercise: Exercise = {
  id: 'own-1',
  title: 'My fill',
  description: 'A fill',
  tempo: { start: 80, target: 120 },
  timeSignature: { beats: 4, unit: 4 },
  measures: [measure],
  tags: ['fill'],
  builtIn: false,
}

const withBeat = (change: object) => ({ exercise: { ...exercise, measures: [{ ...measure, voices: [[{ ...beat, ...change }]] }] } })
const withNote = (change: object) => withBeat({ notes: [{ ...note, ...change }] })
const withMeasure = (change: object) => ({ exercise: { ...exercise, measures: [{ ...measure, ...change }] } })
const withExercise = (change: object) => ({ exercise: { ...exercise, ...change } })

describe('the parser of an exercise', () => {
  it('D10: reads an exercise that uses every field, and hands it on as it is', () => {
    const stored = { exercise, source: { editor: 'sheet', doc: exercise } }
    const read = parseContent.exercise(stored)
    expect(read).toEqual({ ok: true, value: stored })
    expect(read.ok && read.value).toBe(stored)
  })

  it('D10: reads an exercise with nothing but what it must have', () => {
    const least = { exercise: { id: 'own-1', title: '', tempo: { start: 80 }, timeSignature: { beats: 4, unit: 4 }, measures: [] } }
    expect(parseContent.exercise(least)).toEqual({ ok: true, value: least })
  })

  it.each(defaultExercises.map((builtIn) => [builtIn.title, builtIn] as const))('D10: reads what the app itself makes: %s', (_, builtIn) => {
    expect(parseContent.exercise({ exercise: builtIn }).ok).toBe(true)
  })

  it('D10: reads what each editor stored: the sheet editor, a copy, and the grid editor that is gone', () => {
    const doc = newSheetExercise('own-2')
    expect(parseContent.exercise({ exercise: normalize(doc), source: { editor: 'sheet', doc } }).ok).toBe(true)
    // A copy says that it is not built in by a field that is there and undefined.
    expect(parseContent.exercise({ exercise: { ...exercise, builtIn: undefined } }).ok).toBe(true)
    const grid = { id: 'own-3', title: 'Grid', description: '', tempo: 80, timeSignature: { beats: 4, unit: 4 }, rows: ['snare'], measures: [] }
    expect(parseContent.exercise({ exercise: { ...exercise, description: '' }, source: { editor: 'grid', doc: grid } }).ok).toBe(true)
  })

  // What the editors of every version could store, the ones that are gone included.
  it.each<[string, unknown]>([
    ...[1, 12, 16].map((beats): [string, unknown] => [`a time signature of ${beats} beats`, withExercise({ timeSignature: { beats, unit: 8 } })]),
    ...TUPLET_DIVISIONS.map((n): [string, unknown] => [`a tuplet of ${n}`, withBeat({ tuplet: { n } })]),
    ...[{ n: 3, in: 2 }, { n: 5, in: 4 }, { n: 6, in: 4 }].map((tuplet): [string, unknown] => [`the grid editor's tuplet of ${tuplet.n}`, withBeat({ tuplet })]),
    ...[2, 4].map((repeatEnd): [string, unknown] => [`a repeat played ${repeatEnd} times`, withMeasure({ repeatEnd })]),
    // The tempo field took any number that was typed into it.
    ...[1, 2.5, 5000, -5, 1e21].map((start): [string, unknown] => [`a start tempo of ${start}`, withExercise({ tempo: { start } })]),
  ])('D10: reads what an editor of the app could store: %s', (_, stored) => {
    expect(parseContent.exercise(stored).ok).toBe(true)
  })

  const corners = [1, MAX_BEATS].flatMap((beats) =>
    [1, MAX_TUPLET].flatMap((n) => [1, MAX_TUPLET].flatMap((within) => [2, 16].map((unit) => ({ beats, unit, tuplet: { n, in: within } }))))
  )

  it.each(corners)('D10: reads what is just within the limits, and it is drawn and edited like any other: %o', ({ beats, unit, tuplet }) => {
    const bar = { repeatEnd: MAX_PLAYS, voices: [[{ ...beat, dots: 0, tuplet }, { duration: 64, tuplet, notes: [] }], [{ duration: 64, notes: [{ instrument: 'kick' }] }]] }
    const read = parseContent.exercise(withExercise({ timeSignature: { beats, unit }, measures: [bar, { voices: [[]] }] }))
    if (!read.ok) throw new Error('It was not read')
    expect(toAlphaTex(read.value.exercise).length).toBeLessThan(5000)
    for (const voices of ['single', 'separate'] as const) {
      const { ex } = initEditor(read.value.exercise, { autofill: true, voices })
      expect(ex.measures.flatMap((m) => m.voices.flat()).length).toBeLessThan(500)
    }
  })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['a text', 'exercise'],
    ['the exercise alone, not wrapped as it is stored', exercise],
    ['no exercise', { source: { editor: 'sheet', doc: exercise } }],
    ['a source without its editor', { exercise, source: { doc: exercise } }],
    ['a source that is no object', { exercise, source: 'sheet' }],
    ['no id', withExercise({ id: undefined })],
    ['an empty id', withExercise({ id: '' })],
    ['a title that is no text', withExercise({ title: 7 })],
    ['no title', withExercise({ title: undefined })],
    ['a description that is no text', withExercise({ description: 7 })],
    ['no tempo', withExercise({ tempo: undefined })],
    ['a start tempo that is no number', withExercise({ tempo: { start: '80' } })],
    ['a start tempo that is not finite', withExercise({ tempo: { start: Number.POSITIVE_INFINITY } })],
    ['a target tempo that is no number', withExercise({ tempo: { start: 80, target: 'fast' } })],
    ['no time signature', withExercise({ timeSignature: undefined })],
    ['a time signature without beats', withExercise({ timeSignature: { unit: 4 } })],
    ...[0, -4, 2.5, MAX_BEATS + 1, 1e300].map((beats): [string, unknown] => [`a time signature of ${beats} beats`, withExercise({ timeSignature: { beats, unit: 4 } })]),
    ['a unit no note has', withExercise({ timeSignature: { beats: 4, unit: 3 } })],
    ['no bars', withExercise({ measures: undefined })],
    ['bars that are no list', withExercise({ measures: { 0: measure } })],
    ['a bar that is nothing', withExercise({ measures: [null] })],
    ['tags that are no list', withExercise({ tags: 'fill' })],
    ['a tag that is no text', withExercise({ tags: [7] })],
    ['a built-in mark that is no yes or no', withExercise({ builtIn: 'no' })],
    ['a bar with a time signature that is none', withMeasure({ timeSignature: { beats: 6 } })],
    ['a bar of 1e300 beats', withMeasure({ timeSignature: { beats: 1e300, unit: 4 } })],
    ['a repeat start that is no yes or no', withMeasure({ repeatStart: 1 })],
    ['a play count that is no number', withMeasure({ repeatEnd: 'twice' })],
    ...[0, -1, 1.5, MAX_PLAYS + 1].map((repeatEnd): [string, unknown] => [`a repeat played ${repeatEnd} times`, withMeasure({ repeatEnd })]),
    ['a bar without voices', withMeasure({ voices: undefined })],
    ['a bar with no voice', withMeasure({ voices: [] })],
    ['a bar with three voices', withMeasure({ voices: [[], [], []] })],
    ['a voice that is no list', withMeasure({ voices: [{ 0: beat }] })],
    ['a second voice that is no list', withMeasure({ voices: [[], null] })],
    ['a beat that is nothing', withMeasure({ voices: [[null]] })],
    ['a value no beat has', withBeat({ duration: 3 })],
    ['no value', withBeat({ duration: undefined })],
    ['three dots', withBeat({ dots: 3 })],
    ['a tuplet without its number', withBeat({ tuplet: {} })],
    ['a tuplet in a time that is no number', withBeat({ tuplet: { n: 3, in: 'two' } })],
    ...[0, -3, 2.5, MAX_TUPLET + 1].flatMap((odd): Array<[string, unknown]> => [
      [`a tuplet of ${odd}`, withBeat({ tuplet: { n: odd } })],
      [`a tuplet in the time of ${odd}`, withBeat({ tuplet: { n: 3, in: odd } })],
    ]),
    ['a beat without notes', withBeat({ notes: undefined })],
    ['notes that are no list', withBeat({ notes: note })],
    ['four grace notes', withBeat({ grace: 4 })],
    ['grace notes on a drum the kit does not have', withBeat({ graceInstrument: 'cowbell' })],
    ['four tremolo strokes', withBeat({ tremolo: 4 })],
    ['an unknown sticking', withBeat({ sticking: 'X' })],
    ['an unknown dynamic', withBeat({ dynamic: 'loud' })],
    ['a text that is none', withBeat({ text: 7 })],
    ['a drum the kit does not have', withNote({ instrument: 'cowbell' })],
    ['a drum named by what every object has', withNote({ instrument: 'toString' })],
    ['no drum', withNote({ instrument: undefined })],
    ['an unknown accent', withNote({ accent: 'loud' })],
    ['a ghost mark that is no yes or no', withNote({ ghost: 'yes' })],
    ['a staccato mark that is no yes or no', withNote({ staccato: 1 })],
  ])('D10: does not read %s', (_, stored) => {
    expect(parseContent.exercise(stored)).toEqual({ ok: false })
  })
})

describe('the parser of a routine', () => {
  const routine = { id: 'r1', name: 'Warm-up', items: [{ id: 'i1', exerciseId: 'own-1', tempo: 66, note: 'slowly' }, { id: 'i2', exerciseId: 'shuffle', tempo: 80 }] }

  it('D10: reads a routine with its items, and hands it on as it is', () => {
    const read = parseContent.routine(routine)
    expect(read).toEqual({ ok: true, value: routine })
    expect(read.ok && read.value).toBe(routine)
  })

  it('D10: reads an empty routine without a name', () => {
    expect(parseContent.routine({ id: 'r1', name: '', items: [] }).ok).toBe(true)
  })

  const withItem = (change: object) => ({ ...routine, items: [{ ...routine.items[0], ...change }] })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['a list', [routine]],
    ['no id', { ...routine, id: undefined }],
    ['an empty id', { ...routine, id: '' }],
    ['no name', { ...routine, name: undefined }],
    ['a name that is no text', { ...routine, name: 7 }],
    ['no items', { ...routine, items: undefined }],
    ['items that are no list', { ...routine, items: 'none' }],
    ['an item that is nothing', { ...routine, items: [null] }],
    ['an item without its id', withItem({ id: undefined })],
    ['an item without its exercise', withItem({ exerciseId: undefined })],
    ['an item whose exercise is no text', withItem({ exerciseId: 7 })],
    ['an item without its tempo', withItem({ tempo: undefined })],
    ['an item whose tempo is no number', withItem({ tempo: '66' })],
    ['an item whose note is no text', withItem({ note: 7 })],
  ])('D10: does not read %s', (_, stored) => {
    expect(parseContent.routine(stored)).toEqual({ ok: false })
  })
})

describe('the parser of the user settings', () => {
  it.each([
    { autofill: true, voices: 'single' },
    { autofill: false, voices: 'separate' },
  ])('D10: reads %o', (settings) => {
    expect(parseContent.settings(settings)).toEqual({ ok: true, value: settings })
  })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['no autofill', { voices: 'single' }],
    ['an autofill that is no yes or no', { autofill: 'false', voices: 'single' }],
    ['no voice mode', { autofill: true }],
    ['an unknown voice mode', { autofill: true, voices: 'three' }],
  ])('D10: does not read %s', (_, stored) => {
    expect(parseContent.settings(stored)).toEqual({ ok: false })
  })
})

describe("the parser of a routine's Keep running", () => {
  it.each([{ keepRunning: true }, { keepRunning: false }])('D10: reads %o', (prefs) => {
    expect(parseContent['routine-prefs'](prefs)).toEqual({ ok: true, value: prefs })
  })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['no Keep running', {}],
    ['a Keep running that is no yes or no', { keepRunning: 'off' }],
  ])('D10: does not read %s', (_, stored) => {
    expect(parseContent['routine-prefs'](stored)).toEqual({ ok: false })
  })
})
