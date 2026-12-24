import { describe, expect, it } from 'vitest'
import { type Beat, type Duration, type Exercise, type Instrument, validate } from '../../exercise/model'
import {
  accepts,
  type Action,
  canRedo,
  canUndo,
  canSwitchVoice,
  cursorBeat,
  type EditorState,
  editorReducer,
  focusNote,
  HISTORY_LIMIT,
  initEditor,
  isDirty,
  selectedDivision,
  selectedValue,
} from '../editorState'
import { ODD_EXERCISES } from '../../test/oddNumbers'
import { voiceOf } from '../sheet'

const rest = (duration: Duration): Beat => ({ duration, notes: [] })
const hit = (duration: Duration, ...drums: Instrument[]): Beat => ({ duration, notes: drums.map((instrument) => ({ instrument })) })

const exercise = (...bars: Beat[][]): Exercise => ({
  id: 'test',
  title: 'Test',
  tempo: { start: 80 },
  timeSignature: { beats: 4, unit: 4 },
  measures: bars.map((beats) => ({ voices: [beats] })),
})

const fourRests = () => exercise([rest(4), rest(4), rest(4), rest(4)])

const open = (ex: Exercise = fourRests(), settings: Partial<Parameters<typeof initEditor>[1]> = {}) =>
  initEditor(ex, { autofill: true, voices: 'single', ...settings })

const run = (s: EditorState, ...actions: Action[]) => actions.reduce(editorReducer, s)
const enter = (drum: Instrument, chord = false): Action => ({ type: 'enter', drum, chord })

const shape = (beats: Beat[]) =>
  beats.map((b) => `${b.duration}${b.dots ? '.' : ''}${b.tuplet ? `t${b.tuplet.n}` : ''}:${b.notes.map((n) => n.instrument).join('+') || '-'}`)
const hands = (s: EditorState, measure = 0) => shape(voiceOf(s.ex.measures[measure], 0))
const feet = (s: EditorState, measure = 0) => shape(voiceOf(s.ex.measures[measure], 1))

describe('opening an exercise', () => {
  it('starts at the first beat with nothing to undo; a quarter is picked for new beats', () => {
    const s = open()
    expect(s.cursor).toEqual({ measure: 0, voice: 0, beat: 0 })
    expect(selectedValue({ ...s, cursor: { measure: 0, voice: 0, beat: 99 } })).toEqual({ duration: 4, dots: 0 })
    expect(canUndo(s)).toBe(false)
    expect(isDirty(s)).toBe(false)
    expect(s.justSaved).toBe(false)
  })

  it('fills short bars with autofill on and still counts as unchanged', () => {
    const s = open(exercise([hit(4, 'snare')]))
    expect(hands(s)).toEqual(['4:snare', '2.:-'])
    expect(isDirty(s)).toBe(false)
  })

  it('leaves short bars alone with autofill off', () => {
    expect(hands(open(exercise([hit(4, 'snare')]), { autofill: false }))).toEqual(['4:snare'])
  })

  it('merges the feet into the hands in single-voice mode', () => {
    const ex: Exercise = { ...fourRests(), measures: [{ voices: [[hit(1, 'snare')], [hit(1, 'kick')]] }] }
    expect(open(ex).ex.measures[0].voices).toEqual([[hit(1, 'snare', 'kick')]])
  })
})

describe('note entry', () => {
  it('adds the drum and moves to the next beat, as one undo step', () => {
    const s = run(open(), enter('snare'))
    expect(hands(s)).toEqual(['4:snare', '4:-', '4:-', '4:-'])
    expect(s.cursor.beat).toBe(1)
    expect(s.past).toHaveLength(1)
    const back = run(s, { type: 'undo' })
    expect(hands(back)).toEqual(['4:-', '4:-', '4:-', '4:-'])
    expect(back.cursor.beat).toBe(0)
  })

  it('a note entered on a rest takes the selected value with autofill', () => {
    // The gap a shorter value leaves goes right after it.
    const s = run(open(), { type: 'value', duration: 8 }, { type: 'next' }, enter('snare'))
    expect(hands(s)).toEqual(['8:-', '8:snare', '4:-', '4:-', '4:-'])
  })

  it('removes a drum the cursor beat already has, and stays', () => {
    const s = run(open(exercise([hit(4, 'snare', 'kick'), rest(4), rest(2)])), enter('snare'))
    expect(hands(s)).toEqual(['4:kick', '4:-', '2:-'])
    expect(s.cursor.beat).toBe(0)
  })

  it('a chord goes onto the beat the last note went to', () => {
    const s = run(open(), enter('snare'), enter('kick', true))
    expect(hands(s)).toEqual(['4:snare+kick', '4:-', '4:-', '4:-'])
    expect(s.cursor.beat).toBe(1)
  })

  it('a chord after the cursor moved goes onto the cursor beat', () => {
    const s = run(open(), enter('snare'), { type: 'next' }, enter('kick', true))
    expect(hands(s)).toEqual(['4:snare', '4:-', '4:kick', '4:-'])
    expect(s.cursor.beat).toBe(2)
  })

  it('two chords in a row land on the same beat', () => {
    const s = run(open(), enter('snare'), enter('kick', true), enter('hihat', true))
    expect(hands(s)[0]).toBe('4:snare+kick+hihat')
  })

  it('the last drum entered is the focused note', () => {
    const s = run(open(), enter('snare'), enter('kick', true))
    expect(s.focus).toBe('kick')
  })

  it('enters onto the rest next appended, and appends again, without autofill', () => {
    const s = run(open(exercise([hit(4, 'snare')]), { autofill: false }), { type: 'next' }, enter('snare'))
    expect(hands(s)).toEqual(['4:snare', '4:snare', '4:-'])
    expect(s.cursor.beat).toBe(2)
  })

  it('continues into a new bar when the bar is full', () => {
    const s = run(open(), enter('snare'), enter('snare'), enter('snare'), enter('snare'))
    expect(s.ex.measures).toHaveLength(2)
    expect(s.cursor).toEqual({ measure: 1, voice: 0, beat: 0 })
    expect(validate(s.ex)).toEqual([])
  })
})

describe('note entry edges', () => {
  it('a tap on a beat with another drum adds it and moves on', () => {
    const s = run(open(exercise([hit(4, 'snare'), rest(4), rest(2)])), enter('kick'))
    expect(hands(s)[0]).toBe('4:snare+kick')
    expect(s.cursor.beat).toBe(1)
  })

  it('without autofill a note keeps the rest’s value', () => {
    const s = run(open(exercise([rest(4), rest(4)]), { autofill: false }), { type: 'value', duration: 8 }, { type: 'select', cursor: { measure: 0, voice: 0, beat: 1 } }, enter('snare'))
    expect(hands(s).slice(0, 2)).toEqual(['8:-', '4:snare'])
  })

  it('a note at the append position of a full bar adds a beat', () => {
    const s = run(open(exercise([rest(1)])), { type: 'select', cursor: { measure: 0, voice: 0, beat: 1 } }, enter('snare'))
    expect(hands(s)).toEqual(['1:-', '4:snare'])
    expect(focusNote({ ...s, cursor: { measure: 0, voice: 0, beat: 2 } })).toBeUndefined()
  })
})

describe('the selected value follows the cursor beat', () => {
  const t3 = { n: 3 as const }
  const mixed = () =>
    exercise([{ ...hit(4, 'snare'), dots: 1 }, hit(8, 'kick'), { ...hit(8, 'snare'), tuplet: t3 }, { ...rest(8), tuplet: t3 }, { ...rest(8), tuplet: t3 }, rest(4)])
  const select = (beat: number) => ({ type: 'select' as const, cursor: { measure: 0, voice: 0 as const, beat } })

  it('opening shows the first beat’s value', () => {
    expect(selectedValue(open(mixed()))).toEqual({ duration: 4, dots: 1 })
  })

  it('selecting a beat shows its value, rests included', () => {
    expect(selectedValue(run(open(mixed()), select(1)))).toEqual({ duration: 8, dots: 0 })
    expect(selectedValue(run(open(mixed()), select(5)))).toEqual({ duration: 4, dots: 0 })
  })

  it('a tuplet beat shows the tuplet and its division', () => {
    const s = run(open(mixed()), select(5), { type: 'tupletDivision', n: 5 }, select(2))
    expect(selectedValue(s)).toEqual({ duration: 8, dots: 0, tuplet: t3 })
    expect(selectedDivision(s)).toBe(3)
    expect(selectedDivision(run(s, select(0)))).toBe(5)
  })

  it('moving with ◀ and Next ▶ shows the beat it lands on', () => {
    const s = run(open(mixed()), { type: 'next' })
    expect(selectedValue(s)).toEqual({ duration: 8, dots: 0 })
    expect(selectedValue(run(s, { type: 'prev' }))).toEqual({ duration: 4, dots: 1 })
  })

  it('undo shows the beat the cursor returns to', () => {
    const s = run(open(mixed()), select(5), { type: 'value', duration: 16 }, select(0), { type: 'undo' })
    expect(s.cursor.beat).toBe(5)
    expect(selectedValue(s)).toEqual({ duration: 4, dots: 0 })
  })

  it('the dot toggles on the value shown', () => {
    const s = run(open(mixed()), select(5), { type: 'dot' })
    expect(hands(s)[5]).toBe('4.:-')
  })

  it('the append position shows the value picked last', () => {
    const s = run(open(mixed()), select(5), { type: 'value', duration: 8 }, { type: 'select', cursor: { measure: 0, voice: 0, beat: 99 } })
    expect(selectedValue(s).duration).toBe(8)
  })

  it('after note entry the next note keeps the value picked, until the cursor moves', () => {
    const s = run(open(exercise([rest(1)])), { type: 'value', duration: 8 }, enter('snare'))
    expect(hands(s)).toEqual(['8:snare', '2.:-', '8:-'])
    expect(selectedValue(s).duration).toBe(8)
    expect(hands(run(s, enter('snare')))[1]).toBe('8:snare')
    const moved = run(s, { type: 'prev' }, { type: 'next' })
    expect(selectedValue(moved)).toEqual({ duration: 2, dots: 1 })
  })

  it('a note entered on a selected rest keeps the rest’s value', () => {
    const s = run(open(exercise([rest(2), rest(2)])), select(1), enter('snare'))
    expect(hands(s)).toEqual(['2:-', '2:snare'])
  })
})

describe('changing a note value with autofill', () => {
  const groove = () => exercise([hit(4, 'snare'), hit(4, 'kick'), hit(4, 'snare'), hit(4, 'kick')])

  it('longer: the next note is shortened, not deleted', () => {
    const s = run(open(groove()), { type: 'dot' })
    expect(hands(s)).toEqual(['4.:snare', '8:kick', '4:snare', '4:kick'])
  })

  it('shorter: the rest goes right after it', () => {
    const s = run(open(groove()), { type: 'value', duration: 8 })
    expect(hands(s)).toEqual(['8:snare', '8:-', '4:kick', '4:snare', '4:kick'])
  })
})

describe('values', () => {
  it('choosing a value sets it on the cursor beat and selects it', () => {
    const s = run(open(), { type: 'value', duration: 2 })
    expect(s.palette.duration).toBe(2)
    expect(hands(s)).toEqual(['2:-', '4:-', '4:-'])
  })

  it('the dot toggles on the selected value', () => {
    const s = run(open(), { type: 'dot' })
    expect(s.palette.dots).toBe(1)
    expect(hands(s)[0]).toBe('4.:-')
    expect(run(s, { type: 'dot' }).palette.dots).toBe(0)
  })

  it('the tuplet button toggles a tuplet of the remembered division, 3 by default', () => {
    const s = run(open(), { type: 'value', duration: 8 }, { type: 'tuplet' })
    expect(s.palette.tuplet).toEqual({ n: 3 })
    expect(hands(s).slice(0, 3)).toEqual(['8t3:-', '8t3:-', '8t3:-'])
    expect(run(s, { type: 'tuplet' }).palette.tuplet).toBeUndefined()
  })

  it('picking a division remembers it and turns the tuplet on', () => {
    const s = run(open(), { type: 'value', duration: 16 }, { type: 'tupletDivision', n: 5 })
    expect(s.tupletN).toBe(5)
    expect(s.palette.tuplet).toEqual({ n: 5 })
    const off = run(s, { type: 'tuplet' }, { type: 'tuplet' })
    expect(off.palette.tuplet).toEqual({ n: 5 })
  })

  it('leaving a tuplet moves the cursor to the start of the rebuilt group', () => {
    const s = run(open(), { type: 'value', duration: 8 }, { type: 'tuplet' }, { type: 'next' }, { type: 'tuplet' })
    expect(s.cursor.beat).toBe(0)
  })

  it('without autofill only the cursor beat changes', () => {
    const s = run(open(exercise([rest(4)]), { autofill: false }), { type: 'value', duration: 2 })
    expect(hands(s)).toEqual(['2:-'])
  })
})

describe('articulation', () => {
  const snareKick = () => run(open(exercise([hit(4, 'snare', 'kick'), rest(4), rest(2)])), { type: 'select', cursor: { measure: 0, voice: 0, beat: 0 } })

  it('acts on the beat’s first note when nothing is focused', () => {
    const s = run(snareKick(), { type: 'accent', mark: 'accent' })
    expect(cursorBeat(s)?.notes[0]).toEqual({ instrument: 'snare', accent: 'accent' })
  })

  it('acts on the focused note', () => {
    const s = run(open(), enter('snare'), enter('kick', true), { type: 'prev' }, { type: 'select', cursor: { measure: 0, voice: 0, beat: 0 } })
    expect(focusNote(s)?.instrument).toBe('snare')
    const t = run(open(), enter('snare'), enter('kick', true))
    expect(focusNote({ ...t, cursor: { measure: 0, voice: 0, beat: 0 } })?.instrument).toBe('kick')
  })

  it('accent and marcato toggle and clear ghost; ghost clears them', () => {
    let s = run(snareKick(), { type: 'ghost' })
    expect(cursorBeat(s)?.notes[0]).toEqual({ instrument: 'snare', ghost: true })
    s = run(s, { type: 'accent', mark: 'marcato' })
    expect(cursorBeat(s)?.notes[0]).toEqual({ instrument: 'snare', accent: 'marcato' })
    s = run(s, { type: 'ghost' })
    expect(cursorBeat(s)?.notes[0]).toEqual({ instrument: 'snare', ghost: true })
    s = run(s, { type: 'ghost' })
    expect(cursorBeat(s)?.notes[0]).toEqual({ instrument: 'snare' })
  })

  it('does nothing on a rest', () => {
    const s = open()
    expect(run(s, { type: 'accent', mark: 'accent' })).toBe(s)
  })
})

describe('beat tools', () => {
  it('toggle sticking, grace notes and buzz on a beat with a hand drum', () => {
    const s = run(open(exercise([hit(4, 'snare'), rest(4), rest(2)])), { type: 'sticking', sticking: 'L' }, { type: 'grace', grace: 2 }, { type: 'buzz' })
    expect(cursorBeat(s)).toMatchObject({ sticking: 'L', grace: 2, tremolo: 3 })
    const off = run(s, { type: 'sticking', sticking: 'L' }, { type: 'grace', grace: 2 }, { type: 'buzz' })
    expect(cursorBeat(off)).toEqual(hit(4, 'snare'))
  })

  it('do nothing at an append position', () => {
    const s = run(open(exercise([hit(1, 'snare')])), { type: 'select', cursor: { measure: 0, voice: 0, beat: 1 } })
    expect(run(s, { type: 'buzz' })).toBe(s)
  })

  it('do nothing without a hand drum', () => {
    const s = open(exercise([hit(4, 'kick'), rest(4), rest(2)]))
    expect(run(s, { type: 'sticking', sticking: 'R' })).toBe(s)
  })
})

describe('moving', () => {
  it('next and prev move the cursor without an undo step and clear the focus', () => {
    const s = run(open(), enter('snare'), { type: 'next' })
    expect(s.cursor.beat).toBe(2)
    expect(s.focus).toBeNull()
    expect(s.past).toHaveLength(1)
    expect(run(s, { type: 'prev' }).cursor.beat).toBe(1)
  })

  it('selecting a beat clamps to what exists', () => {
    const s = run(open(), { type: 'select', cursor: { measure: 5, voice: 1, beat: 9 } })
    expect(s.cursor).toEqual({ measure: 0, voice: 0, beat: 4 })
  })
})

describe('delete and insert', () => {
  it('delete with autofill turns a note into a rest', () => {
    const s = run(open(exercise([hit(4, 'snare'), rest(4), rest(2)])), { type: 'delete' })
    expect(hands(s)).toEqual(['4:-', '4:-', '2:-'])
  })

  it('delete without autofill removes the beat and steps back', () => {
    const s = run(open(exercise([hit(4, 'snare'), hit(4, 'kick')]), { autofill: false }), { type: 'next' }, { type: 'delete' })
    expect(hands(s)).toEqual(['4:snare'])
    expect(s.cursor.beat).toBe(0)
  })

  it('delete does nothing at an append position', () => {
    const s = run(open(exercise([hit(4, 'snare')]), { autofill: false }), { type: 'select', cursor: { measure: 0, voice: 0, beat: 1 } })
    expect(s.cursor.beat).toBe(1)
    expect(run(s, { type: 'delete' })).toBe(s)
  })

  it('insert before puts a rest of the selected value before the cursor beat', () => {
    const s = run(open(exercise([hit(4, 'snare')]), { autofill: false }), { type: 'value', duration: 8 }, { type: 'insertBefore' })
    expect(hands(s)).toEqual(['8:-', '8:snare'])
  })
})

describe('bar tools', () => {
  const twoBars = () => open(exercise([hit(1, 'snare')], [hit(1, 'kick')]))

  it('duplicate copies the bar after it, without repeat marks, and moves into the copy', () => {
    const s = run(twoBars(), { type: 'repeatStart' }, { type: 'duplicateBar' })
    expect(s.ex.measures.map((m: { voices: Beat[][] }) => shape(m.voices[0]))).toEqual([['1:snare'], ['1:snare'], ['1:kick']])
    expect(s.ex.measures[1].repeatStart).toBeUndefined()
    expect(s.cursor).toEqual({ measure: 1, voice: 0, beat: 0 })
  })

  it('+ empty bar adds a rest bar after the cursor bar', () => {
    const s = run(twoBars(), { type: 'emptyBar' })
    expect(hands(s, 1)).toEqual(['1:-'])
    expect(s.cursor.measure).toBe(1)
  })

  it('repeat start and repeat end (×2) toggle', () => {
    const s = run(twoBars(), { type: 'repeatStart' }, { type: 'repeatEnd' })
    expect(s.ex.measures[0]).toMatchObject({ repeatStart: true, repeatEnd: 2 })
    const off = run(s, { type: 'repeatStart' }, { type: 'repeatEnd' })
    expect(off.ex.measures[0]).not.toHaveProperty('repeatStart')
    expect(off.ex.measures[0]).not.toHaveProperty('repeatEnd')
  })

  it('clear bar turns it back into rests', () => {
    expect(hands(run(twoBars(), { type: 'clearBar' }))).toEqual(['1:-'])
  })

  it('delete bar removes it and moves to the bar before', () => {
    const s = run(twoBars(), { type: 'select', cursor: { measure: 1, voice: 0, beat: 0 } }, { type: 'deleteBar' })
    expect(s.ex.measures).toHaveLength(1)
    expect(s.cursor).toEqual({ measure: 0, voice: 0, beat: 0 })
  })
})

describe('undo and redo', () => {
  it('redo restores what undo took back, until the next change', () => {
    const s = run(open(), enter('snare'), enter('kick'), { type: 'undo' })
    expect(canRedo(s)).toBe(true)
    expect(hands(run(s, { type: 'redo' }))).toEqual(['4:snare', '4:kick', '4:-', '4:-'])
    expect(canRedo(run(s, enter('tomHigh')))).toBe(false)
  })

  it('undo steps back one change at a time', () => {
    const s = run(open(), enter('snare'), enter('kick'), { type: 'undo' })
    expect(canUndo(s)).toBe(true)
    expect(hands(run(s, { type: 'undo' }))[0]).toBe('4:-')
    expect(canUndo(run(s, { type: 'undo' }))).toBe(false)
  })

  it('undo after saving clears “Saved”', () => {
    expect(run(open(), enter('snare'), { type: 'saved' }, { type: 'undo' }).justSaved).toBe(false)
  })

  it('undo and redo with nothing to do change nothing', () => {
    const s = open()
    expect(run(s, { type: 'undo' })).toBe(s)
    expect(run(s, { type: 'redo' })).toBe(s)
  })

  it('keeps at most 200 steps', () => {
    const titles: Action[] = Array.from({ length: HISTORY_LIMIT + 5 }, (_, i) => ({ type: 'title', title: `T${i}` }))
    const s = run(open(), ...titles)
    expect(s.past).toHaveLength(HISTORY_LIMIT)
    expect(s.past[0].ex.title).toBe('T4')
  })

  it('an edit that changes nothing is not an undo step', () => {
    const s = run(open(), { type: 'value', duration: 4 })
    expect(canUndo(s)).toBe(false)
  })
})

describe('unsaved changes', () => {
  it('a change makes the exercise dirty; undoing back makes it clean again', () => {
    const s = run(open(), enter('snare'))
    expect(isDirty(s)).toBe(true)
    expect(isDirty(run(s, { type: 'undo' }))).toBe(false)
  })

  it('saving makes it clean and shows saved until the next change', () => {
    const s = run(open(), enter('snare'), { type: 'saved' })
    expect(isDirty(s)).toBe(false)
    expect(s.justSaved).toBe(true)
    const t = run(s, enter('kick'))
    expect(t.justSaved).toBe(false)
    expect(isDirty(run(t, { type: 'undo' }))).toBe(false)
  })
})

describe('unsaved changes on top of another version', () => {
  const settings = { autofill: true, voices: 'single' } as const
  const withSnare = () => exercise([hit(4, 'snare'), rest(4), rest(4), rest(4)])

  it('W6: an exercise opened on top of a saved one is unsaved changes at once, with nothing to undo', () => {
    const s = initEditor(withSnare(), settings, false, fourRests())
    expect(hands(s)).toEqual(['4:snare', '4:-', '4:-', '4:-'])
    expect(isDirty(s)).toBe(true)
    expect(canUndo(s)).toBe(false)
    expect(s.justSaved).toBe(false)
  })

  it('W6: saving it makes it clean, and it is clean from the start when the saved one has the same music', () => {
    expect(isDirty(run(initEditor(withSnare(), settings, false, fourRests()), { type: 'saved' }))).toBe(false)
    expect(isDirty(initEditor(withSnare(), settings, false, withSnare()))).toBe(false)
  })

  it('W6: the saved one is shaped the same way as the one on the sheet: filled by autofill, and in the voice mode', () => {
    // A short bar is filled in the saved one too, so the rest that autofill adds is no unsaved change.
    const filled = exercise([hit(4, 'snare'), { duration: 2, dots: 1, notes: [] }])
    expect(isDirty(initEditor(filled, settings, false, exercise([hit(4, 'snare')])))).toBe(false)
    expect(isDirty(initEditor(filled, { ...settings, autofill: false }, false, exercise([hit(4, 'snare')])))).toBe(true)
    // The feet of the saved one are merged onto the hands' stems like those on the sheet.
    const twoVoices: Exercise = { ...fourRests(), measures: [{ voices: [[hit(1, 'snare')], [hit(1, 'kick')]] }] }
    expect(initEditor(fourRests(), settings, false, twoVoices).saved?.measures[0].voices).toEqual([[hit(1, 'snare', 'kick')]])
    expect(isDirty(initEditor(exercise([hit(1, 'snare', 'kick')]), settings, false, twoVoices))).toBe(false)
  })

  it('W12: what is on the sheet becomes unsaved changes on top of another version, and stays as it is', () => {
    const edited = run(open(), enter('snare'), { type: 'saved' })
    const s = run(edited, { type: 'onTopOf', saved: exercise([hit(4, 'kick'), rest(4), rest(4), rest(4)]) })
    expect(isDirty(s)).toBe(true)
    expect(s.justSaved).toBe(false)
    expect({ ex: s.ex, cursor: s.cursor, past: s.past, future: s.future }).toEqual({ ex: edited.ex, cursor: edited.cursor, past: edited.past, future: edited.future })
    // Saving is what makes it clean again.
    expect(isDirty(run(s, { type: 'saved' }))).toBe(false)
  })

  it('W12: on top of a version with the same music nothing is unsaved, however that version is shaped', () => {
    const s = run(open(fourRests()), enter('snare'), { type: 'onTopOf', saved: exercise([hit(4, 'snare'), rest(4), rest(4)]) })
    expect(hands(s)).toEqual(['4:snare', '4:-', '4:-', '4:-'])
    expect(isDirty(s)).toBe(false)
    const twoVoices: Exercise = { ...fourRests(), measures: [{ voices: [[hit(1, 'snare')], [hit(1, 'kick')]] }] }
    expect(isDirty(run(open(exercise([hit(1, 'snare', 'kick')])), { type: 'onTopOf', saved: twoVoices }))).toBe(false)
  })

  it('W9: with nothing saved to be on top of, all that is on the sheet is unsaved until it is saved, in either voice mode', () => {
    const s = initEditor(withSnare(), settings, false, null)
    expect(isDirty(s)).toBe(true)
    expect(isDirty(run(s, { type: 'voices', mode: 'separate' }))).toBe(true)
    expect(isDirty(run(s, { type: 'saved' }))).toBe(false)
  })

  it('W12: what was just saved is unsaved again when its saved version is gone', () => {
    const s = run(open(), enter('snare'), { type: 'saved' }, { type: 'onTopOf', saved: null })
    expect(hands(s)).toEqual(['4:snare', '4:-', '4:-', '4:-'])
    expect(isDirty(s)).toBe(true)
    expect(s.justSaved).toBe(false)
  })
})

describe('settings', () => {
  it('title, time signature and tempo are undoable changes', () => {
    const s = run(open(), { type: 'title', title: 'Groove' }, { type: 'beats', delta: -1 }, { type: 'unit' }, { type: 'tempo', bpm: 120 })
    expect(s.ex).toMatchObject({ title: 'Groove', timeSignature: { beats: 3, unit: 8 }, tempo: { start: 120 } })
    expect(s.past).toHaveLength(4)
  })

  it('beats stay between 1 and 16', () => {
    const one = run(open(), ...Array.from({ length: 5 }, (): Action => ({ type: 'beats', delta: -1 })))
    expect(one.ex.timeSignature.beats).toBe(1)
    const many = run(open(), ...Array.from({ length: 20 }, (): Action => ({ type: 'beats', delta: 1 })))
    expect(many.ex.timeSignature.beats).toBe(16)
  })

  it('turning autofill on fills all short bars at once', () => {
    const s = run(open(exercise([hit(4, 'snare')], [hit(2, 'kick')]), { autofill: false }), { type: 'autofill', on: true })
    expect(s.autofill).toBe(true)
    expect(validate(s.ex)).toEqual([])
  })
})

describe('separate hand and feet voices', () => {
  const groove = () => exercise([hit(4, 'hihat', 'kick'), hit(4, 'hihat', 'snare'), hit(4, 'hihat', 'kick'), hit(4, 'hihat', 'snare')])

  it('puts the feet into their own voice in every bar', () => {
    const s = run(open(groove()), { type: 'voices', mode: 'separate' })
    expect(hands(s)).toEqual(['4:hihat', '4:hihat+snare', '4:hihat', '4:hihat+snare'])
    expect(feet(s)).toEqual(['4:kick', '4:-', '4:kick', '4:-'])
    expect(s.voices).toBe('separate')
  })

  it('switching modes is not a change and not an undo step', () => {
    const s = run(open(groove()), enter('crash', true), { type: 'voices', mode: 'separate' })
    expect(s.past).toHaveLength(1)
    expect(run(open(groove()), { type: 'voices', mode: 'separate' }).past).toHaveLength(0)
    expect(isDirty(run(open(groove()), { type: 'voices', mode: 'separate' }))).toBe(false)
  })

  it('undo after switching restores the earlier music in the new mode', () => {
    const s = run(open(groove()), { type: 'select', cursor: { measure: 0, voice: 0, beat: 1 } }, enter('tomHigh'), { type: 'voices', mode: 'separate' }, { type: 'undo' })
    expect(hands(s)).toEqual(['4:hihat', '4:hihat+snare', '4:hihat', '4:hihat+snare'])
    expect(feet(s)).toEqual(['4:kick', '4:-', '4:kick', '4:-'])
  })

  it('offers the voice switch in every bar, and new bars get a feet voice of rests', () => {
    const s = run(open(groove(), { voices: 'separate' }), { type: 'emptyBar' })
    expect(canSwitchVoice(s)).toBe(true)
    expect(feet(s, 1)).toEqual(['1:-'])
    const f = run(s, { type: 'switchVoice' })
    expect(f.cursor).toEqual({ measure: 1, voice: 1, beat: 0 })
  })

  it('each voice takes only its own drums', () => {
    const s = open(groove(), { voices: 'separate' })
    expect(run(s, enter('kick'))).toBe(s)
    const f = run(s, { type: 'switchVoice' })
    expect(run(f, enter('snare'))).toBe(f)
    expect(feet(run(f, { type: 'next' }, enter('hihatPedal')))).toEqual(['4:kick', '4:hihatPedal', '4:kick', '4:-'])
  })

  it('changing a feet value is an unsaved change', () => {
    const s = run(open(groove(), { voices: 'separate' }), { type: 'switchVoice' }, { type: 'value', duration: 2 })
    expect(feet(s)).toEqual(['2:kick', '4:kick', '4:-'])
    expect(isDirty(s)).toBe(true)
  })

  it('switching modes there and back after a change keeps it a change; undoing it all is clean', () => {
    const s = run(open(groove()), enter('crash', true), { type: 'voices', mode: 'separate' }, { type: 'voices', mode: 'single' })
    expect(isDirty(s)).toBe(true)
    expect(isDirty(run(s, { type: 'undo' }))).toBe(false)
  })

  it('turning it off merges the feet back', () => {
    const s = run(open(groove(), { voices: 'separate' }), { type: 'voices', mode: 'single' })
    expect(s.ex.measures[0].voices).toHaveLength(1)
    expect(hands(s)).toEqual(['4:hihat+kick', '4:hihat+snare', '4:hihat+kick', '4:hihat+snare'])
  })

  it('in single-voice mode, the switch is offered only in fallback bars', () => {
    expect(canSwitchVoice(open(groove()))).toBe(false)
    const fallback: Exercise = { ...groove(), measures: [{ voices: [[{ ...hit(8, 'snare'), tuplet: { n: 3 } }, { ...rest(8), tuplet: { n: 3 } }, { ...rest(8), tuplet: { n: 3 } }, rest(4), rest(2)], [rest(8), hit(8, 'kick'), rest(4), rest(2)]] }] }
    const s = open(fallback)
    expect(canSwitchVoice(s)).toBe(true)
    const f = run(s, { type: 'switchVoice' })
    expect(f.cursor.voice).toBe(1)
    expect(run(f, { type: 'switchVoice' }).cursor.voice).toBe(0)
  })

  it('selecting the feet works in a bar whose feet voice has one beat', () => {
    const ex: Exercise = { ...groove(), measures: [{ voices: [[hit(1, 'snare')], [hit(1, 'kick')]] }] }
    const s = run(open(ex, { voices: 'separate' }), { type: 'select', cursor: { measure: 0, voice: 1, beat: 0 } })
    expect(s.cursor.voice).toBe(1)
  })
})

describe('bugs found in review', () => {
  const t3 = { n: 3 }
  const triplet = (duration: Duration, ...drums: Instrument[]): Beat => ({ ...hit(duration, ...drums), tuplet: t3 })
  const last = (beat: number, measure = 0, voice: 0 | 1 = 0): Action => ({ type: 'select', cursor: { measure, voice, beat } })

  it('entering the last triplet of the last bar starts a whole group in the new bar', () => {
    const s = run(open(exercise([rest(2), rest(4), triplet(8, 'snare'), triplet(8, 'snare'), rest(8)].map((b, i) => (i === 4 ? { ...b, tuplet: t3 } : b)))), last(4), enter('snare'))
    expect(s.cursor).toEqual({ measure: 1, voice: 0, beat: 0 })
    expect(hands(s, 1)).toEqual(['8t3:-', '8t3:-', '8t3:-', '2.:-'])
    expect(validate(s.ex)).toEqual([])
  })

  it('a tuplet started on a dotted beat drops the dot, also for the next notes', () => {
    const s = run(open(), { type: 'dot' }, { type: 'tuplet' })
    expect(hands(s)).toEqual(['4t3:-', '4t3:-', '4t3:-', '4:-', '4:-'])
    expect(s.palette).toMatchObject({ dots: 0, tuplet: t3 })
  })

  it('a dot inside a tuplet stays when its own division is picked again', () => {
    const s = run(open(exercise([triplet(8, 'snare'), triplet(8, 'snare'), triplet(8, 'snare'), rest(4), rest(2)])), { type: 'dot' })
    expect(hands(run(s, { type: 'tupletDivision', n: 3 }))).toEqual(hands(s))
  })

  it('switching a mark on and off again leaves nothing to save', () => {
    const ex: Exercise = { ...exercise([hit(4, 'snare')]), measures: [{ repeatStart: true, voices: [[hit(1, 'snare')]] }] }
    expect(isDirty(run(open(ex), { type: 'repeatStart' }, { type: 'repeatStart' }))).toBe(false)
  })

  it('an edit that changes nothing keeps redo', () => {
    const s = run(open(exercise([{ notes: [{ instrument: 'snare' }], duration: 8 }]), { autofill: false }), { type: 'ghost' }, { type: 'undo' })
    const same = run(s, { type: 'value', duration: 8 })
    expect(canRedo(same)).toBe(true)
    expect(canUndo(same)).toBe(false)
  })

  it('a kick at the end of the feet voice continues in the feet of a new bar when voices are separate', () => {
    const s = run(open(exercise([hit(1, 'snare')]), { voices: 'separate' }), last(0, 0, 1), enter('kick'))
    expect(s.cursor).toEqual({ measure: 1, voice: 1, beat: 0 })
    expect(voiceOf(s.ex.measures[1], 0)).toHaveLength(1)
  })

  it('a single-voice exercise gets no feet voice in a new bar', () => {
    const ex = { ...exercise([]), measures: [{ voices: [[triplet(4), triplet(4), triplet(4), rest(2)], [hit(2, 'kick'), hit(4, 'kick'), hit(4, 'kick')]] }] } as Exercise
    const hard = { ...ex, measures: [{ voices: [[triplet(2, 'snare'), triplet(2, 'snare'), triplet(2, 'snare')], ex.measures[0].voices[1]!] }] } as Exercise
    const s = run(open(hard), last(2, 0, 1), { type: 'next' })
    expect(s.cursor).toEqual({ measure: 1, voice: 0, beat: 0 })
    expect(feet(s, 1)).toEqual([])
  })

  it('a kick that had to stay in the hands can still be removed there when voices are separate', () => {
    const hard: Exercise = {
      ...exercise([]),
      measures: [{ voices: [[triplet(8, 'snare'), triplet(8, 'snare', 'kick'), triplet(8, 'snare'), rest(4), rest(2)], [hit(8, 'kick'), hit(8, 'kick'), rest(4), rest(2)]] }],
    }
    const s = run(open(hard, { voices: 'separate' }), last(1))
    expect(accepts(s, 'kick')).toBe(true)
    const removed = run(s, enter('kick'))
    expect(hands(removed)[1]).toBe('8t3:snare')
    expect(accepts(removed, 'kick')).toBe(false)
  })
})

describe('an exercise the app would not write', () => {
  const settings = [true, false].flatMap((autofill) => (['single', 'separate'] as const).map((voices) => ({ autofill, voices })))
  const allBeats = (s: EditorState) => s.ex.measures.flatMap((m) => m.voices.flat())
  /** Everything that sets a value, fills a bar or moves on, from the first beat. */
  const edits: Action[] = [
    { type: 'select', cursor: { measure: 0, voice: 0, beat: 1 } },
    enter('snare'),
    { type: 'value', duration: 8 },
    { type: 'dot' },
    { type: 'tupletDivision', n: 5 },
    { type: 'tuplet' },
    { type: 'delete' },
    { type: 'next' },
    { type: 'insertBefore' },
    { type: 'duplicateBar' },
    { type: 'emptyBar' },
    { type: 'voices', mode: 'separate' },
    { type: 'voices', mode: 'single' },
  ]

  it.each(ODD_EXERCISES)('D10: opens and can be edited with %s', (_, odd) => {
    for (const setting of settings) {
      const opened = open(odd, setting)
      expect(allBeats(opened).length).toBeLessThan(100)
      expect(isDirty(opened)).toBe(false)
      // Each edit alone, and all of them one after the other.
      for (const edit of edits) expect(allBeats(run(opened, edit)).length).toBeLessThan(300)
      expect(allBeats(run(opened, ...edits)).length).toBeLessThan(1000)
    }
  })

  it('D10: a bar that is too long to be filled keeps its notes, and one tap on the time signature makes it a usual one', () => {
    const long = open({ ...exercise([hit(4, 'snare')]), timeSignature: { beats: 1e300, unit: 4 } })
    expect(hands(long)).toEqual(['4:snare'])
    const usual = run(long, { type: 'beats', delta: -1 })
    expect(usual.ex.timeSignature.beats).toBe(16)
    expect(hands(usual)).toEqual(['4:snare', '1.:-', '1:-', '1:-', '4:-'])
  })

  it.each(settings)('D10: one without bars opens with one bar of rests, which is no unsaved change: %o', (setting) => {
    const opened = open(exercise(), setting)
    expect(hands(opened)).toEqual(['1:-'])
    expect(isDirty(opened)).toBe(false)
    expect(cursorBeat(opened)).toEqual(rest(1))
    expect(hands(run(opened, enter('snare')))[0]).toMatch(/snare/)
    // It can be what the unsaved changes are on top of, too.
    expect(isDirty(initEditor(exercise(), setting, false, fourRests()))).toBe(true)
  })
})
