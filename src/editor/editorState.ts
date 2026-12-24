/**
 * Sheet editor state as one pure reducer: every action sees the state the previous one left, so two
 * fast note-button presses (a two-finger chord) can't overwrite each other. Every change to the
 * exercise goes through `commit`, which shapes it (autofill, feet voice), records an undo step and
 * keeps the cursor on something that exists.
 */
import { type Beat, type Duration, type Exercise, type Instrument, KIT, type Measure, type Note, type Sticking } from '../exercise/model'
import type { UserSettings } from '../store/content'
import {
  addBar,
  applyRhythm,
  clearBar,
  type Cursor,
  deleteBar,
  deleteBeat,
  deleteWithAutofill,
  fitAll,
  getBeat,
  insertRestBefore,
  next,
  overwriteRhythmAt,
  type Palette,
  prev,
  toggleInstrument,
  updateBeat,
  updateMeasure,
  updateNote,
  voiceOf,
  withABar,
} from './sheet'
import { fitFeet, isFeet, musicKey, toMode, type VoiceMode } from './voices'

export const HISTORY_LIMIT = 200
export const TUPLET_DIVISIONS = [3, 5, 6, 7] as const
export type TupletDivision = (typeof TUPLET_DIVISIONS)[number]

export interface Snapshot {
  ex: Exercise
  cursor: Cursor
}

export interface EditorState extends UserSettings, Snapshot {
  /** The value picked last. Shown, and used, only where the cursor beat has no value to show: see selectedValue. */
  palette: Palette
  /** The division picked last; the tuplet button turns it on unless the cursor beat shows another. */
  tupletN: TupletDivision
  /** The last note button tapped; articulation acts on it. */
  focus: Instrument | null
  past: Snapshot[]
  future: Snapshot[]
  /**
   * The last saved (or opened) exercise, in the current voice mode. null: nothing is saved that what is on
   * the sheet could be the same as, so all of it is unsaved changes.
   */
  saved: Exercise | null
  /** "Saved ✓" until the next change. */
  justSaved: boolean
  /** Where the last entered note went, and where entry moved the cursor: the target of a chord. */
  lastEntry: { beat: Cursor; movedTo: Cursor } | null
}

export type Action =
  | { type: 'enter'; drum: Instrument; chord: boolean }
  | { type: 'value'; duration: Duration }
  | { type: 'dot' }
  | { type: 'tuplet' }
  | { type: 'tupletDivision'; n: TupletDivision }
  | { type: 'accent'; mark: 'accent' | 'marcato' }
  | { type: 'ghost' }
  | { type: 'sticking'; sticking: Sticking }
  | { type: 'grace'; grace: 1 | 2 | 3 }
  | { type: 'buzz' }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'select'; cursor: Cursor }
  | { type: 'switchVoice' }
  | { type: 'delete' }
  | { type: 'insertBefore' }
  | { type: 'duplicateBar' }
  | { type: 'emptyBar' }
  | { type: 'repeatStart' }
  | { type: 'repeatEnd' }
  | { type: 'clearBar' }
  | { type: 'deleteBar' }
  | { type: 'title'; title: string }
  | { type: 'beats'; delta: 1 | -1 }
  | { type: 'unit' }
  | { type: 'tempo'; bpm: number }
  | { type: 'autofill'; on: boolean }
  | { type: 'voices'; mode: VoiceMode }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'saved' }
  | { type: 'onTopOf'; saved: Exercise | null }

// --- shaping and the commit path ---------------------------------------------

/** The document as the settings keep it: bars filled with autofill, a feet voice everywhere when separate. */
function shapeEx(settings: UserSettings, ex: Exercise): Exercise {
  const withFeet = settings.voices === 'separate' ? fitFeet(ex) : ex
  return settings.autofill ? fitAll(withFeet) : withFeet
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** The nearest cursor that exists: a bar, a voice the bar has, a beat or the append position. */
function clampCursor(ex: Exercise, c: Cursor): Cursor {
  const measure = clamp(c.measure, 0, ex.measures.length - 1)
  const m = ex.measures[measure]
  const voice = c.voice === 1 && voiceOf(m, 1).length > 0 ? 1 : 0
  return { measure, voice, beat: clamp(c.beat, 0, voiceOf(m, voice).length) }
}

const same = (a: Exercise, b: Exercise) => a === b || musicKey(a) === musicKey(b)

/** The one way the exercise changes. An edit that changes nothing moves the cursor but records no step. */
function commit(s: EditorState, ex: Exercise, cursor: Cursor = s.cursor): EditorState {
  const shaped = shapeEx(s, ex)
  if (same(shaped, s.ex)) return { ...s, cursor: clampCursor(s.ex, cursor) }
  return {
    ...s,
    ex: shaped,
    cursor: clampCursor(shaped, cursor),
    past: [...s.past, { ex: s.ex, cursor: s.cursor }].slice(-HISTORY_LIMIT),
    future: [],
    justSaved: false,
  }
}

/** A document as the editor holds it: with at least one bar, in the voice mode of the settings, and shaped by them. */
const shaped = (settings: UserSettings, ex: Exercise) => shapeEx(settings, toMode(withABar(ex), settings.voices))
/** The saved document as the editor holds it, when there is one. */
const shapedSaved = (settings: UserSettings, saved: Exercise | null) => saved && shaped(settings, saved)

/**
 * `justSaved` is for an exercise that was saved on the way into the editor. `saved` is the saved document
 * when that is not `initial`: the editor then opens `initial` as unsaved changes on top of it (rule W6), or
 * on top of nothing when it is null (rule W9).
 */
export function initEditor(initial: Exercise, settings: UserSettings, justSaved = false, saved: Exercise | null = initial): EditorState {
  const ex = shaped(settings, initial)
  return {
    ...settings,
    ex,
    cursor: { measure: 0, voice: 0, beat: 0 },
    palette: { duration: 4, dots: 0 },
    tupletN: 3,
    focus: null,
    past: [],
    future: [],
    saved: shapedSaved(settings, saved),
    justSaved,
    lastEntry: null,
  }
}

// --- selectors ------------------------------------------------------------------

export const cursorBeat = (s: EditorState): Beat | undefined => getBeat(s.ex, s.cursor)

const sameCursor = (a: Cursor, b: Cursor) => a.measure === b.measure && a.voice === b.voice && a.beat === b.beat
const valueOf = (b: Beat): Palette => ({ duration: b.duration, dots: b.dots ? 1 : 0, ...(b.tuplet ? { tuplet: b.tuplet } : {}) })

/**
 * The selected value: what the toolbar shows, and what new notes, Next ▶ and Insert before use.
 * It is the cursor beat's own value, except where note entry left the cursor (the next note keeps
 * the value picked) and at an append position (no beat): there it is the value picked last.
 */
export function selectedValue(s: EditorState): Palette {
  const b = cursorBeat(s)
  const afterEntry = !!s.lastEntry && sameCursor(s.lastEntry.movedTo, s.cursor)
  return b && !afterEntry ? valueOf(b) : s.palette
}

/** The tuplet division shown: the selected value's, else the one picked last. */
export const selectedDivision = (s: EditorState): TupletDivision =>
  TUPLET_DIVISIONS.find((d) => d === selectedValue(s).tuplet?.n) ?? s.tupletN
export const canUndo = (s: EditorState) => s.past.length > 0
export const canRedo = (s: EditorState) => s.future.length > 0
export const isDirty = (s: EditorState) => s.saved === null || musicKey(s.ex) !== musicKey(s.saved)
const hasHandDrum = (b?: Beat) => !!b?.notes.some((n) => !isFeet(n))
export const hasHands = (s: EditorState) => hasHandDrum(cursorBeat(s))
export const canSwitchVoice = (s: EditorState) => s.voices === 'separate' || voiceOf(s.ex.measures[s.cursor.measure], 1).length > 0

/** The note articulation acts on: the focused drum if the beat has it, else the beat's first note. */
export function focusNote(s: EditorState): Note | undefined {
  const notes = cursorBeat(s)?.notes ?? []
  return notes.find((n) => n.instrument === s.focus) ?? notes[0]
}

/**
 * In separate mode each voice takes only its own drums; otherwise any voice takes any drum. A drum the
 * beat already has is always accepted, so a kick that had to stay in the hands can be removed.
 */
export const accepts = (s: Pick<EditorState, 'ex' | 'voices' | 'cursor'>, drum: Instrument) =>
  s.voices === 'single' ||
  (KIT[drum].voice === 1) === (s.cursor.voice === 1) ||
  !!getBeat(s.ex, s.cursor)?.notes.some((n) => n.instrument === drum)

// --- note entry ---------------------------------------------------------------------

/** Toggles a drum on the beat at `c`. With autofill, a note entered on a rest takes the selected value. */
function toggleAt(s: EditorState, c: Cursor, drum: Instrument, value: Palette): { ex: Exercise; c: Cursor } {
  const b = getBeat(s.ex, c)
  const r = s.autofill && !b?.notes.length ? overwriteRhythmAt(s.ex, c, value) : { ex: s.ex, beat: c.beat }
  const at = { ...c, beat: r.beat }
  return { ex: shapeEx(s, toggleInstrument(r.ex, at, drum, value)), c: at }
}

/** A tap adds the drum and moves on (one undo step); a chord stays on the last entered beat; a tap on a drum the beat has removes it. */
function enter(s: EditorState, drum: Instrument, chord: boolean): EditorState {
  const le = s.lastEntry
  const target = chord && le && sameCursor(le.movedTo, s.cursor) ? le.beat : s.cursor
  if (!accepts({ ...s, cursor: target }, drum)) return s
  const had = !!getBeat(s.ex, target)?.notes.some((n) => n.instrument === drum)
  const value = selectedValue(s)
  const edited = toggleAt(s, target, drum, value)
  if (chord || had) return { ...commit(s, edited.ex, chord ? s.cursor : edited.c), focus: drum }
  const r = next(edited.ex, edited.c, value, s.voices === 'separate')
  return { ...commit(s, r.ex, r.c), focus: drum, palette: value, lastEntry: { beat: edited.c, movedTo: r.c } }
}

// --- rhythm ---------------------------------------------------------------------------

/** Sets the selected value with `patch` and applies it to the cursor beat. */
function setRhythm(s: EditorState, patch: Partial<Palette>): EditorState {
  const palette = { ...selectedValue(s), ...patch }
  if (!s.autofill) return { ...commit(s, applyRhythm(s.ex, s.cursor, palette)), palette }
  const r = overwriteRhythmAt(s.ex, s.cursor, palette)
  return { ...commit(s, r.ex, { ...s.cursor, beat: r.beat }), palette }
}

/** Makes the cursor beat a tuplet of `n`. A new division starts a group without a dot; the beat's own one keeps it. */
const setTuplet = (s: EditorState, n: TupletDivision) =>
  setRhythm(s, { tuplet: { n }, ...(selectedValue(s).tuplet?.n === n ? {} : { dots: 0 }) })

// --- articulation and beat tools ---------------------------------------------------

/** A copy of `obj` with `key` set, or without it when `value` is undefined (keeps stored JSON clean). */
function setOrDrop<T extends object, K extends keyof T>(obj: T, key: K, value: T[K] | undefined): T {
  const out = { ...obj }
  if (value === undefined) delete out[key]
  else out[key] = value
  return out
}

function articulate(s: EditorState, fn: (n: Note) => Note): EditorState {
  const note = focusNote(s)
  return note ? commit(s, updateNote(s.ex, s.cursor, note.instrument, fn)) : s
}

const accent = (mark: 'accent' | 'marcato') => (n: Note) => setOrDrop(setOrDrop(n, 'ghost', undefined), 'accent', n.accent === mark ? undefined : mark)
const ghost = (n: Note) => setOrDrop(setOrDrop(n, 'accent', undefined), 'ghost', n.ghost ? undefined : true)

/** Sticking, grace notes and buzz apply only to beats with a hand-played drum. */
function beatTool<K extends 'sticking' | 'grace' | 'tremolo'>(s: EditorState, key: K, value: Beat[K]): EditorState {
  if (!hasHands(s)) return s
  return commit(s, updateBeat(s.ex, s.cursor, (b) => setOrDrop(b, key, b[key] === value ? undefined : value)))
}

// --- moving, delete, insert ---------------------------------------------------------

// Moving ends note entry: the cursor beat's value shows again, and a chord no longer joins the last note.
function goNext(s: EditorState): EditorState {
  const r = next(s.ex, s.cursor, selectedValue(s), s.voices === 'separate')
  return { ...commit(s, r.ex, r.c), focus: null, lastEntry: null }
}

const moveTo = (s: EditorState, c: Cursor): EditorState => ({ ...s, cursor: clampCursor(s.ex, c), focus: null, lastEntry: null })

function del(s: EditorState): EditorState {
  if (!cursorBeat(s)) return s
  if (!s.autofill) return { ...commit(s, deleteBeat(s.ex, s.cursor), { ...s.cursor, beat: Math.max(0, s.cursor.beat - 1) }), lastEntry: null }
  const r = deleteWithAutofill(s.ex, s.cursor)
  return { ...commit(s, r.ex, { ...s.cursor, beat: r.beat }), lastEntry: null }
}

function switchVoice(s: EditorState): EditorState {
  if (!canSwitchVoice(s)) return s
  return { ...s, cursor: { measure: s.cursor.measure, voice: s.cursor.voice === 0 ? 1 : 0, beat: 0 } }
}

// --- bars ---------------------------------------------------------------------------------

const barStart = (measure: number): Cursor => ({ measure, voice: 0, beat: 0 })
const editBar = (s: EditorState, fn: (m: Measure) => Measure) => commit(s, updateMeasure(s.ex, s.cursor.measure, fn))

// --- settings -------------------------------------------------------------------------------

const editExercise = (s: EditorState, fn: (ex: Exercise) => Exercise) => commit(s, fn(s.ex))

function setBeats(s: EditorState, delta: 1 | -1): EditorState {
  return editExercise(s, (ex) => ({ ...ex, timeSignature: { ...ex.timeSignature, beats: clamp(ex.timeSignature.beats + delta, 1, 16) } }))
}

function setAutofill(s: EditorState, on: boolean): EditorState {
  const t = { ...s, autofill: on }
  return on ? commit(t, t.ex) : t
}

/** Reshapes the document, its history and the saved state for the other mode. Not an undo step: the music is the same. */
function setVoices(s: EditorState, mode: VoiceMode): EditorState {
  const settings = { autofill: s.autofill, voices: mode }
  const reshape = (snap: Snapshot): Snapshot => {
    const ex = shaped(settings, snap.ex)
    return { ex, cursor: clampCursor(ex, snap.cursor) }
  }
  const now = reshape(s)
  return {
    ...s,
    ...now,
    voices: mode,
    past: s.past.map(reshape),
    future: s.future.map(reshape),
    saved: shapedSaved(settings, s.saved),
    lastEntry: null,
  }
}

// --- history -------------------------------------------------------------------------------

/** Moves one step between the stacks: undo takes from the past, redo from the future. */
function travel(s: EditorState, from: 'past' | 'future'): EditorState {
  const to = from === 'past' ? 'future' : 'past'
  const snap = s[from].at(-1)
  if (!snap) return s
  const here = { ex: s.ex, cursor: s.cursor }
  return { ...s, ...snap, [from]: s[from].slice(0, -1), [to]: [...s[to], here], justSaved: false, lastEntry: null }
}

// --- the reducer -----------------------------------------------------------------------------

type Handlers = { [T in Action['type']]: (s: EditorState, a: Extract<Action, { type: T }>) => EditorState }

const HANDLERS: Handlers = {
  enter: (s, a) => enter(s, a.drum, a.chord),
  value: (s, a) => setRhythm(s, { duration: a.duration }),
  dot: (s) => setRhythm(s, { dots: selectedValue(s).dots ? 0 : 1 }),
  tuplet: (s) => (selectedValue(s).tuplet ? setRhythm(s, { tuplet: undefined }) : setTuplet(s, s.tupletN)),
  tupletDivision: (s, a) => setTuplet({ ...s, tupletN: a.n }, a.n),
  accent: (s, a) => articulate(s, accent(a.mark)),
  ghost: (s) => articulate(s, ghost),
  sticking: (s, a) => beatTool(s, 'sticking', a.sticking),
  grace: (s, a) => beatTool(s, 'grace', a.grace),
  buzz: (s) => beatTool(s, 'tremolo', 3),
  next: goNext,
  prev: (s) => moveTo(s, prev(s.ex, s.cursor)),
  select: (s, a) => moveTo(s, a.cursor),
  switchVoice,
  delete: del,
  insertBefore: (s) => commit(s, insertRestBefore(s.ex, s.cursor, selectedValue(s))),
  duplicateBar: (s) => commit(s, addBar(s.ex, s.cursor.measure, true), barStart(s.cursor.measure + 1)),
  emptyBar: (s) => commit(s, addBar(s.ex, s.cursor.measure, false), barStart(s.cursor.measure + 1)),
  repeatStart: (s) => editBar(s, (m) => setOrDrop(m, 'repeatStart', m.repeatStart ? undefined : true)),
  repeatEnd: (s) => editBar(s, (m) => setOrDrop(m, 'repeatEnd', m.repeatEnd ? undefined : 2)),
  clearBar: (s) => commit(s, clearBar(s.ex, s.cursor.measure), barStart(s.cursor.measure)),
  deleteBar: (s) => commit(s, deleteBar(s.ex, s.cursor.measure), barStart(Math.max(0, s.cursor.measure - 1))),
  title: (s, a) => editExercise(s, (ex) => ({ ...ex, title: a.title })),
  beats: (s, a) => setBeats(s, a.delta),
  unit: (s) => editExercise(s, (ex) => ({ ...ex, timeSignature: { ...ex.timeSignature, unit: ex.timeSignature.unit === 4 ? 8 : 4 } })),
  tempo: (s, a) => editExercise(s, (ex) => ({ ...ex, tempo: { ...ex.tempo, start: a.bpm } })),
  autofill: (s, a) => setAutofill(s, a.on),
  voices: (s, a) => setVoices(s, a.mode),
  undo: (s) => travel(s, 'past'),
  redo: (s) => travel(s, 'future'),
  saved: (s) => ({ ...s, saved: s.ex, justSaved: true }),
  // What is on the sheet stays, and is unsaved changes on top of another saved document, or of none, from now on (rule W12).
  onTopOf: (s, a) => ({ ...s, saved: shapedSaved(s, a.saved), justSaved: false }),
}

export function editorReducer(s: EditorState, a: Action): EditorState {
  return (HANDLERS[a.type] as (s: EditorState, a: Action) => EditorState)(s, a)
}
