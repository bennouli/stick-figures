/**
 * What the record of each kind holds, and the parser that says whether the app can show it (rule D10).
 *
 * A parser checks what the app needs in order to show the record without failing, and nothing beyond
 * that. What passes is handed on as it is, not copied: a record that did not change stays the same object,
 * so nothing that shows it is drawn again. What does not pass, for example a record written by a newer
 * version of the app, stays stored and is not shown.
 */

import type { VoiceMode } from '../editor/voices'
import { type Beat, type Exercise, type Instrument, KIT, MAX_BEATS, MAX_PLAYS, MAX_TUPLET, type Measure, type Note, type TimeSignature, type Tuplet } from '../exercise/model'
import type { Routine, RoutineItem } from '../routines/model'
import { type Content, failed, fieldsOf, isNonEmptyText, isObject, type Kind, parsed, type Parsed } from '../sync/protocol'

/** One of the user's own exercises, as it is stored. */
export interface StoredExercise {
  exercise: Exercise
  /** Editor-specific source document, so the exercise can be re-opened in the editor that made it. */
  source?: { editor: string; doc: unknown }
}

/** A routine as it is stored: without its Keep running, which is a record of its own (rule E6). */
export type StoredRoutine = Pick<Routine, 'id' | 'name' | 'items'>

/** The user settings: the editor's autofill and its voice mode (rule E7). */
export interface UserSettings {
  autofill: boolean
  voices: VoiceMode
}

/** What is stored beside a routine and is no part of it: whether a running click carries on (rule E6). */
export interface RoutinePrefs {
  keepRunning: boolean
}

/** The content of a record of each kind. */
export interface Contents {
  exercise: StoredExercise
  routine: StoredRoutine
  settings: UserSettings
  'routine-prefs': RoutinePrefs
}

type Guard<T> = (value: unknown) => value is T

const isText: Guard<string> = (value) => typeof value === 'string'
const isNumber: Guard<number> = (value): value is number => typeof value === 'number' && Number.isFinite(value)
/**
 * Passes the whole numbers from 1 to `most`, for what an exercise counts. The limits are wide: well above
 * what an editor of any version of the app could store, since what does not pass is not shown any more.
 */
const isCountUpTo =
  (most: number): Guard<number> =>
  (value): value is number =>
    isNumber(value) && Number.isInteger(value) && value >= 1 && value <= most
const isYesOrNo: Guard<boolean> = (value) => typeof value === 'boolean'
const isAnything: Guard<unknown> = (_value): _value is unknown => true

const oneOf =
  <const T>(values: readonly T[]): Guard<T> =>
  (value): value is T =>
    values.some((allowed) => allowed === value)

/** Passes what is left out, and what is there and passes `is`. */
const optional =
  <T>(is: Guard<T>): Guard<T | undefined> =>
  (value): value is T | undefined =>
    value === undefined || is(value)

const listOf =
  <T>(is: Guard<T>): Guard<T[]> =>
  (value): value is T[] =>
    Array.isArray(value) && value.every(is)

/**
 * Passes an object whose every field passes its guard. It takes a guard for each field of `T`, also for
 * the optional ones, so a field that is added to `T` cannot be forgotten here.
 */
const shape =
  <T>(fields: { [K in keyof T]-?: Guard<T[K]> }): Guard<T> =>
  (value): value is T =>
    isObject(value) && Object.entries<Guard<unknown>>(fields).every(([name, is]) => is(value[name]))

const isInstrument: Guard<Instrument> = (value): value is Instrument => isText(value) && Object.hasOwn(KIT, value)

const isTimeSignature = shape<TimeSignature>({ beats: isCountUpTo(MAX_BEATS), unit: oneOf([2, 4, 8, 16]) })

const isNote = shape<Note>({
  instrument: isInstrument,
  accent: optional(oneOf(['accent', 'marcato'])),
  ghost: optional(isYesOrNo),
  staccato: optional(isYesOrNo),
})

const isBeat = shape<Beat>({
  duration: oneOf([1, 2, 4, 8, 16, 32, 64]),
  dots: optional(oneOf([0, 1, 2])),
  tuplet: optional(shape<Tuplet>({ n: isCountUpTo(MAX_TUPLET), in: optional(isCountUpTo(MAX_TUPLET)) })),
  notes: listOf(isNote),
  grace: optional(oneOf([1, 2, 3])),
  graceInstrument: optional(isInstrument),
  tremolo: optional(oneOf([1, 2, 3])),
  sticking: optional(oneOf(['R', 'L', 'RL', 'B'])),
  dynamic: optional(oneOf(['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'])),
  text: optional(isText),
})

const isVoice = listOf(isBeat)
/** The hands, or the hands and the feet. */
const isVoices: Guard<Measure['voices']> = (value): value is Measure['voices'] => Array.isArray(value) && (value.length === 1 || value.length === 2) && value.every(isVoice)

const isMeasure = shape<Measure>({
  timeSignature: optional(isTimeSignature),
  repeatStart: optional(isYesOrNo),
  repeatEnd: optional(isCountUpTo(MAX_PLAYS)),
  voices: isVoices,
})

const isExercise = shape<Exercise>({
  id: isNonEmptyText,
  title: isText,
  description: optional(isText),
  // Any number: the editors once stored whatever was typed as the tempo. What plays it brings it into the metronome's range.
  tempo: shape<Exercise['tempo']>({ start: isNumber, target: optional(isNumber) }),
  timeSignature: isTimeSignature,
  // May be empty: the editor gives an exercise without bars its first one.
  measures: listOf(isMeasure),
  tags: optional(listOf(isText)),
  builtIn: optional(isYesOrNo),
})

const isStoredExercise = shape<StoredExercise>({
  exercise: isExercise,
  // The source is written and never read. Only that it names its editor is checked.
  source: optional(shape<NonNullable<StoredExercise['source']>>({ editor: isText, doc: isAnything })),
})

const isStoredRoutine = shape<StoredRoutine>({
  id: isNonEmptyText,
  name: isText,
  items: listOf(shape<RoutineItem>({ id: isText, exerciseId: isText, tempo: isNumber, note: optional(isText) })),
})

const isUserSettings = shape<UserSettings>({ autofill: isYesOrNo, voices: oneOf(['single', 'separate']) })

const isRoutinePrefs = shape<RoutinePrefs>({ keepRunning: isYesOrNo })

const parserOf =
  <T>(is: Guard<T>) =>
  (doc: unknown): Parsed<T> =>
    is(doc) ? parsed(doc) : failed

/** The parser of each kind. There is one for every kind: a kind without one does not compile. */
export const parseContent: { [K in Kind]: (doc: unknown) => Parsed<Contents[K]> } = {
  exercise: parserOf(isStoredExercise),
  routine: parserOf(isStoredRoutine),
  settings: parserOf(isUserSettings),
  'routine-prefs': parserOf(isRoutinePrefs),
}

/** The same thing under another id. What is no object names none, and stays as it is. */
const named = (thing: unknown, id: string) => (isObject(thing) ? { ...thing, id } : thing)

/**
 * The content of an exercise or a routine for a record under another id. Both name their id themselves, and
 * the catalogs leave out what names another one than its record's. So does the document that an exercise was
 * written as. Whatever else is in the content stays as it is, also what this version of the app cannot read.
 */
export const underId: { [K in 'exercise' | 'routine']: (doc: Content, id: string) => Content } = {
  exercise(doc, id) {
    const { exercise, source } = fieldsOf(doc)
    return { ...doc, exercise: named(exercise, id), ...(isObject(source) && { source: { ...source, doc: named(source.doc, id) } }) }
  },
  routine: (doc, id) => ({ ...doc, id }),
}
