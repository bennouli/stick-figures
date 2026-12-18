import { AlphaTabApi, LogLevel, model, NotationElement, Settings, StaveProfile } from '@coderline/alphatab'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { type Duration, type Exercise, type Instrument, KIT, type Sticking, TPQ, validate } from '../exercise/model'
import type { StoredExercise } from '../exercise/store'
import { mergeFeetIntoHands, toAlphaTex } from '../exercise/toAlphaTex'
import {
  addBar,
  applyRhythm,
  clearBar,
  deleteWithAutofill,
  type Cursor,
  deleteBar,
  deleteBeat,
  fill,
  fitAll,
  getBeat,
  insertRestBefore,
  next,
  normalize,
  overwriteRhythmAt,
  type Palette,
  prev,
  toggleInstrument,
  updateBeat,
  updateMeasure,
  updateNote,
  voiceOf,
} from './sheet'
import { DrumIcon } from './DrumIcon'
import { TupletIcon } from './TupletIcon'
import './SheetEditor.css'

const CONTROLS_KEY = 'stick-figures.editor.controls'
/** Sheet padding plus the info line at its bottom, in px. */
const SHEET_CHROME = 48
/** Max pointer travel in px for a press to count as a tap. */
const TAP_SLOP = 10

const KIT_GROUPS: { name: string; drums: Instrument[] }[] = [
  { name: 'Snare', drums: ['snare', 'snareRim', 'snareCrossStick'] },
  { name: 'Hats', drums: ['hihat', 'hihatHalf', 'hihatOpen', 'hihatPedal'] },
  { name: 'Cymbals', drums: ['ride', 'rideBell', 'crash', 'crash2', 'splash', 'china'] },
  { name: 'Toms', drums: ['tomHigh', 'tomMid', 'tomFloor'] },
]

/** Short labels under the pad icons (the group name already says "hats", "toms" …). */
const PAD_LABEL: Partial<Record<Instrument, string>> = {
  hihat: 'Closed',
  hihatHalf: 'Half open',
  hihatOpen: 'Open',
  tomHigh: 'High',
  tomMid: 'Mid',
  tomFloor: 'Floor',
  snareRim: 'Rimshot',
  snareCrossStick: 'Cross-stick',
  hihatPedal: 'Pedal',
}

// SMuFL "individual notes" from the Bravura music font, so all values share one size and baseline.
const DURATIONS: { d: Duration; label: string; name: string }[] = [
  { d: 1, label: '\uE1D2', name: 'Whole' },
  { d: 2, label: '\uE1D3', name: 'Half' },
  { d: 4, label: '\uE1D5', name: 'Quarter' },
  { d: 8, label: '\uE1D7', name: 'Eighth' },
  { d: 16, label: '\uE1D9', name: 'Sixteenth' },
  { d: 32, label: '\uE1DB', name: 'Thirty-second' },
]
interface Snapshot {
  ex: Exercise
  cursor: Cursor
}
const HISTORY_LIMIT = 200
const AUTOFILL_KEY = 'stick-figures.editor.autofill'
const TUPLETS = [3, 5, 6, 7] as const
/** SMuFL augmentation dot, drawn after a metronome-mark note glyph. */
const DOT_GLYPH = '\uE1E7'
const LONG_PRESS_MS = 450

interface Props {
  initial: Exercise
  onSave: (item: StoredExercise) => void
  onClose: () => void
}

export default function SheetEditor({ initial, onSave, onClose }: Props) {
  // Single voice: kick and hi-hat pedal share the stems with the hands.
  const [autofill, setAutofill] = useState(() => localStorage.getItem(AUTOFILL_KEY) !== 'false')
  const [start] = useState<Exercise>(() => {
    const merged = mergeFeetIntoHands(initial)
    return localStorage.getItem(AUTOFILL_KEY) !== 'false' ? fitAll(merged) : merged
  })
  const [ex, setEx] = useState<Exercise>(start)
  // Edits are immutable and undo restores the same objects, so identity tells whether anything changed.
  const [savedEx, setSavedEx] = useState<Exercise>(start)
  const dirty = ex !== savedEx
  const [confirmClose, setConfirmClose] = useState(false)
  const [cursor, setCursor] = useState<Cursor>({ measure: 0, voice: 0, beat: 0 })
  const [palette, setPalette] = useState<Palette>({ duration: 4, dots: 0 })
  const [focus, setFocus] = useState<Instrument | null>(null)
  const [saved, setSaved] = useState(false)

  const host = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  // Save and settings live in the app header (slot rendered by App).
  const [headerSlot] = useState(() => document.getElementById('header-actions'))
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [sheetMin, setSheetMin] = useState<number | undefined>(undefined)
  const [controls, setControls] = useState(() => localStorage.getItem(CONTROLS_KEY) !== 'hidden')
  const api = useRef<AlphaTabApi | null>(null)
  const [highlight, setHighlight] = useState<{ x: number; y: number; w: number; h: number } | null>(null)

  // Keep the selected beat in view inside the scrollable sheet.
  useEffect(() => {
    const el = sheet.current
    if (!el || !highlight) return
    const pad = 24
    const info = 36 // the sticky info line covers the bottom of the sheet
    const top = highlight.y
    const bottom = highlight.y + highlight.h + pad + info
    if (top < el.scrollTop + pad) el.scrollTo({ top: Math.max(0, top - pad), behavior: 'smooth' })
    else if (bottom > el.scrollTop + el.clientHeight) el.scrollTo({ top: bottom - el.clientHeight, behavior: 'smooth' })
  }, [highlight])

  const toggleControls = () =>
    setControls((v) => {
      localStorage.setItem(CONTROLS_KEY, v ? 'hidden' : 'shown')
      return !v
    })
  const [barMarks, setBarMarks] = useState<{ x: number; y: number; w: number; h: number; kind: 'over' | 'under'; label: string }[]>([])
  const renderedEx = useMemo(() => normalize(ex), [ex])
  const issues = useMemo(() => validate(renderedEx), [renderedEx])
  const beat = getBeat(ex, cursor)
  const badBars = new Set(issues.map((i) => i.measure)).size

  // --- undo / redo: snapshots of exercise + cursor ---------------------------
  const [past, setPast] = useState<Snapshot[]>([])
  const [future, setFuture] = useState<Snapshot[]>([])

  /** Every edit goes through here, so it can be undone. */
  const commit = (nextEx: Exercise) => {
    if (nextEx === ex) return
    setPast((p) => [...p, { ex, cursor }].slice(-HISTORY_LIMIT))
    setFuture([])
    setSaved(false)
    setEx(nextEx)
  }

  const change = (fn: (e: Exercise) => Exercise) => commit(autofill ? fitAll(fn(ex)) : fn(ex))

  const undo = () => {
    const prevSnap = past.at(-1)
    if (!prevSnap) return
    setPast((p) => p.slice(0, -1))
    setFuture((f) => [...f, { ex, cursor }])
    setEx(prevSnap.ex)
    setCursor(prevSnap.cursor)
    setSaved(false)
  }

  const redo = () => {
    const nextSnap = future.at(-1)
    if (!nextSnap) return
    setFuture((f) => f.slice(0, -1))
    setPast((p) => [...p, { ex, cursor }])
    setEx(nextSnap.ex)
    setCursor(nextSnap.cursor)
    setSaved(false)
  }

  // Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y (e.g. with a keyboard attached to the tablet).
  const keys = useRef({ undo, redo })
  useEffect(() => {
    keys.current = { undo, redo }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).tagName === 'INPUT') return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) keys.current.undo()
      else if ((k === 'z' && e.shiftKey) || k === 'y') keys.current.redo()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!settingsOpen && !confirmClose) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setSettingsOpen(false)
      setConfirmClose(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [settingsOpen, confirmClose])

  const toggleAutofill = () => {
    const on = !autofill
    setAutofill(on)
    localStorage.setItem(AUTOFILL_KEY, String(on))
    if (on) commit(fitAll(ex))
  }

  // --- alphaTab setup -------------------------------------------------------
  useEffect(() => {
    const s = new Settings()
    s.core.fontDirectory = `${import.meta.env.BASE_URL}font/`
    s.core.useWorkers = false
    s.core.enableLazyLoading = false
    s.core.logLevel = LogLevel.Warning
    s.player.enablePlayer = false
    s.display.staveProfile = StaveProfile.Score
    s.display.scale = 1.3
    s.display.resources.secondaryGlyphColor = model.Color.fromJson('#000000')!
    s.notation.elements.set(NotationElement.ScoreTitle, false)
    s.notation.elements.set(NotationElement.EffectDynamics, false)
    s.notation.elements.set(NotationElement.EffectTempo, false)
    const a = new AlphaTabApi(host.current!, s)
    api.current = a
    return () => {
      a.destroy()
      api.current = null
    }
  }, [])

  useEffect(() => {
    api.current?.tex(toAlphaTex(renderedEx))
  }, [renderedEx])

  // Finds the alphaTab beat that corresponds to a model beat (grace beats are extra in alphaTab).
  const atBeat = (c: Cursor) => {
    const bar = api.current?.score?.tracks[0]?.staves[0]?.bars[c.measure]
    const voice = bar?.voices[c.voice]
    if (!voice || voiceOf(ex.measures[c.measure], c.voice).length === 0) return undefined
    return voice.beats.filter((b) => b.graceType === 0)[c.beat]
  }

  // Cursor highlight, recomputed after every render.
  useEffect(() => {
    const a = api.current
    if (!a) return
    const update = () => {
      const b = atBeat(cursor)
      const lookup = a.boundsLookup
      // Mark bars that are too long (red) or not full (yellow).
      const marks: typeof barMarks = []
      ex.measures.forEach((m, mi) => {
        ;([0, 1] as const).forEach((v) => {
          if (v === 1 && voiceOf(m, 1).length === 0) return
          const f = fill(ex, mi, v)
          if (Math.abs(f.used - f.total) < 0.5) return
          const first = a.score?.tracks[0]?.staves[0]?.bars[mi]?.voices[0]?.beats[0]
          const bb = first && lookup?.findBeat(first)
          if (!bb) return
          const r = bb.barBounds.realBounds
          const diff = Math.abs(f.used - f.total) / TPQ
          const q = Number.isInteger(diff) ? String(diff) : diff.toFixed(2)
          marks.push({
            ...r,
            kind: f.used > f.total ? 'over' : 'under',
            label: f.used > f.total ? `${q} quarter${diff === 1 ? '' : 's'} too long` : `${q} quarter${diff === 1 ? '' : 's'} missing`,
          })
        })
      })
      setBarMarks(marks)
      // The sheet always keeps room for two lines of bars; the dock below takes the rest.
      const systems = lookup?.staffSystems ?? []
      if (systems.length) {
        const one = systems[0].realBounds
        const two = systems[1]?.realBounds
        const bottom = two ? two.y + two.h : one.y + one.h * 2 + one.y
        setSheetMin(Math.ceil(bottom) + SHEET_CHROME)
      }
      if (b && lookup) {
        const bb = lookup.findBeat(b)
        if (bb) {
          const r = bb.realBounds
          const staff = bb.barBounds.realBounds
          setHighlight({ x: r.x, y: staff.y, w: Math.max(r.w, 18), h: staff.h })
          return
        }
      }
      // No model beat at the cursor.
      const rendered = api.current?.score?.tracks[0]?.staves[0]?.bars[cursor.measure]?.voices[0]?.beats.filter((x) => x.graceType === 0) ?? []
      const modelBeats = voiceOf(ex.measures[cursor.measure], cursor.voice)
      if (modelBeats.length === 0) {
        // Empty bar: alphaTab shows filler rests there; highlight the first one.
        const bb = rendered[0] && lookup?.findBeat(rendered[0])
        if (bb) {
          const r = bb.realBounds
          setHighlight({ x: r.x, y: bb.barBounds.realBounds.y, w: Math.max(r.w, 18), h: bb.barBounds.realBounds.h })
          return
        }
      } else {
        // Append position: just after the last beat.
        const last = rendered[modelBeats.length - 1]
        const bb = last && lookup?.findBeat(last)
        if (bb) {
          const r = bb.realBounds
          setHighlight({ x: r.x + r.w, y: bb.barBounds.realBounds.y, w: 18, h: bb.barBounds.realBounds.h })
          return
        }
      }
      setHighlight(null)
    }
    a.renderFinished.on(update)
    update()
    return () => a.renderFinished.off(update)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, ex])

  // Tap on the sheet: pick the beat under the finger; above the middle -> hands, below -> feet.
  // Select on tap/click only, so scrolling or dragging across the sheet never moves the cursor.
  // Browsers don't fire click after a touch scroll; the distance check also catches mouse drags.
  const pressAt = useRef<{ x: number; y: number } | null>(null)
  const onPointerDown = (e: React.PointerEvent) => {
    pressAt.current = { x: e.clientX, y: e.clientY }
  }
  const onTap = (e: React.MouseEvent) => {
    const start = pressAt.current
    pressAt.current = null
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_SLOP) return
    const a = api.current
    const lookup = a?.boundsLookup
    const surface = host.current?.querySelector('.at-surface') ?? host.current
    if (!a || !lookup || !surface) return
    const rect = surface.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const hit = lookup.getBeatAtPos(x, y)
    if (!hit) return
    const mi = hit.voice.bar.index
    const barBounds = lookup.findBeat(hit)?.barBounds.realBounds
    const twoVoices = voiceOf(ex.measures[mi], 1).length > 0
    const voice: 0 | 1 = twoVoices && barBounds && y > barBounds.y + barBounds.h * 0.62 ? 1 : 0
    const modelBeats = voiceOf(ex.measures[mi], voice)
    if (modelBeats.length === 0) return setCursor({ measure: mi, voice, beat: 0 })
    // Nearest beat of the chosen voice by x.
    const atBeats = a.score!.tracks[0].staves[0].bars[mi].voices[voice]?.beats.filter((b) => b.graceType === 0) ?? []
    let best = 0
    let bestDist = Infinity
    atBeats.forEach((b, i) => {
      const r = lookup.findBeat(b)?.realBounds
      if (!r) return
      const d = Math.abs(r.x + r.w / 2 - x)
      if (d < bestDist) {
        bestDist = d
        best = i
      }
    })
    setCursor({ measure: mi, voice, beat: Math.min(best, modelBeats.length - 1) })
    setFocus(null)
  }

  // --- actions --------------------------------------------------------------
  /** Toggle a drum on the beat at `c`; returns the edited exercise (autofill applied) and where the beat is now. */
  const toggleAt = (e: Exercise, c: Cursor, inst: Instrument): { ex: Exercise; c: Cursor } => {
    // Autofill: a note entered on a rest takes the selected note value, like in notation software.
    // Leaving a tuplet rebuilds its group from the start, so the beat can move.
    const b = getBeat(e, c)
    const r = autofill && (!b || b.notes.length === 0) ? overwriteRhythmAt(e, c, palette) : { ex: e, beat: c.beat }
    const at = { ...c, beat: r.beat }
    const out = toggleInstrument(r.ex, at, inst, palette)
    return { ex: autofill ? fitAll(out) : out, c: at }
  }

  // Pads: adding a note moves the cursor one beat forward (one undo step). Pads pressed while
  // another pad is still held (two fingers) or with Shift go onto the same beat, to build chords.
  // Tapping a drum the beat already has removes it and stays.
  const held = useRef(new Set<number>())
  // The beat the last pad hit went to, valid while the cursor still sits where that hit moved it.
  const lastHit = useRef<{ beat: Cursor; movedTo: Cursor } | null>(null)
  useEffect(() => {
    const release = (e: PointerEvent) => {
      held.current.delete(e.pointerId)
    }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [])

  const hitPad = (inst: Instrument, chord: boolean) => {
    setFocus(inst)
    const lh = lastHit.current
    const sameSpot = lh && lh.movedTo.measure === cursor.measure && lh.movedTo.voice === cursor.voice && lh.movedTo.beat === cursor.beat
    const target = chord && lh && sameSpot ? lh.beat : cursor
    const had = !!getBeat(ex, target)?.notes.some((n) => n.instrument === inst)
    const edited = toggleAt(ex, target, inst)
    if (chord || had) {
      commit(edited.ex)
      if (!chord) setCursor(edited.c)
      return
    }
    const r = next(edited.ex, edited.c, palette)
    commit(autofill ? fitAll(r.ex) : r.ex)
    setCursor(r.c)
    lastHit.current = { beat: edited.c, movedTo: r.c }
  }

  const onPadDown = (e: React.PointerEvent, inst: Instrument) => {
    if (e.button !== 0) return
    const chord = e.shiftKey || held.current.size > 0
    held.current.add(e.pointerId)
    hitPad(inst, chord)
  }
  // Keyboard activation (Enter/Space) arrives as a click with detail 0; pointer input is handled on down.
  const onPadClick = (e: React.MouseEvent, inst: Instrument) => {
    if (e.detail === 0) hitPad(inst, e.shiftKey)
  }

  const setRhythm = (p: Partial<Palette>) => {
    const np = { ...palette, ...p }
    setPalette(np)
    if (!autofill) return change((e) => applyRhythm(e, cursor, np))
    const r = overwriteRhythmAt(ex, cursor, np)
    commit(fitAll(r.ex))
    if (r.beat !== cursor.beat) setCursor({ ...cursor, beat: r.beat })
  }

  // Tuplet button: tap toggles a tuplet of the remembered division, long press picks the division.
  const valueGlyph = DURATIONS.find((v) => v.d === palette.duration) ?? DURATIONS[2]
  const [tupletN, setTupletN] = useState<number>(palette.tuplet?.n ?? 3)
  const [tupletMenu, setTupletMenu] = useState(false)
  const pressTimer = useRef<number | null>(null)
  const longPressed = useRef(false)
  const toggleTuplet = () => setRhythm({ tuplet: palette.tuplet ? undefined : { n: tupletN } })
  const pickTuplet = (n: number) => {
    setTupletN(n)
    setTupletMenu(false)
    setRhythm({ tuplet: { n } })
  }
  const cancelTupletPress = () => {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current)
    pressTimer.current = null
  }
  const startTupletPress = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    longPressed.current = false
    cancelTupletPress()
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null
      longPressed.current = true
      setTupletMenu(true)
    }, LONG_PRESS_MS)
  }
  const endTupletPress = () => {
    const wasPending = pressTimer.current !== null
    cancelTupletPress()
    if (wasPending && !longPressed.current) toggleTuplet()
  }

  const goNext = () => {
    const r = next(ex, cursor, palette)
    commit(autofill ? fitAll(r.ex) : r.ex)
    setCursor(r.c)
    setFocus(null)
  }

  const goPrev = () => {
    setCursor(prev(ex, cursor))
    setFocus(null)
  }

  const del = () => {
    if (!beat) return
    if (autofill) {
      const r = deleteWithAutofill(ex, cursor)
      change(() => r.ex)
      setCursor((c) => ({ ...c, beat: r.beat }))
      return
    }
    change((e) => deleteBeat(e, cursor))
    setCursor((c) => ({ ...c, beat: Math.max(0, c.beat - 1) }))
  }

  // Sticking, grace notes and buzz only make sense for drums played with the hands.
  const hasHands = !!beat?.notes.some((n) => KIT[n.instrument].voice === 0)
  const focusNote = beat?.notes.find((n) => n.instrument === focus) ?? beat?.notes[0]
  const save = () => {
    onSave({ exercise: normalize(ex), source: { editor: 'sheet', doc: ex } })
    setSaved(true)
    setSavedEx(ex)
  }

  const requestClose = () => (dirty ? setConfirmClose(true) : onClose())

  const headerActions = (
    <span className="se-header">
      <button className="se-icon" onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)" aria-label="Undo">
        ↶
      </button>
      <button className="se-icon" onClick={redo} disabled={!future.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
        ↷
      </button>
      <button className="primary" onClick={save}>
        {saved ? 'Saved ✓' : 'Save'}
      </button>
      <button className="se-cog" aria-label="Exercise settings" title="Exercise settings" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)}>
        ⚙
      </button>
      <button className="se-close" aria-label="Close editor" title="Close editor" onClick={requestClose}>
        ✕
      </button>
    </span>
  )

  const settingsModal = settingsOpen && (
    <div className="se-backdrop" onClick={() => setSettingsOpen(false)}>
      <div className="se-modal" role="dialog" aria-modal="true" aria-labelledby="se-modal-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="se-modal-title">Exercise settings</h2>
        <label>
          Title
          <input className="se-title" value={ex.title} onChange={(e) => change((x) => ({ ...x, title: e.target.value }))} />
        </label>
        <div className="se-modal-row">
          <span>Time signature</span>
          <span className="se-inline">
            <button aria-label="Fewer beats" onClick={() => change((x) => ({ ...x, timeSignature: { ...x.timeSignature, beats: Math.max(1, x.timeSignature.beats - 1) } }))}>−</button>
            <b>
              {ex.timeSignature.beats}/{ex.timeSignature.unit}
            </b>
            <button aria-label="More beats" onClick={() => change((x) => ({ ...x, timeSignature: { ...x.timeSignature, beats: Math.min(16, x.timeSignature.beats + 1) } }))}>+</button>
            <button onClick={() => change((x) => ({ ...x, timeSignature: { ...x.timeSignature, unit: x.timeSignature.unit === 4 ? 8 : 4 } }))}>
              /{ex.timeSignature.unit === 4 ? 8 : 4}
            </button>
          </span>
        </div>
        <div className="se-modal-row">
          <span>Start tempo (BPM)</span>
          <input className="se-tempo" type="number" min={20} max={300} value={ex.tempo.start} onChange={(e) => change((x) => ({ ...x, tempo: { ...x.tempo, start: Number(e.target.value) || 80 } }))} />
        </div>
        <div className="se-modal-row">
          <span>
            Autofill rests
            <small>Keep every bar full: new notes overwrite rests, gaps become rests.</small>
          </span>
          <button aria-pressed={autofill} onClick={toggleAutofill}>
            {autofill ? 'On' : 'Off'}
          </button>
        </div>
        <div className="se-modal-actions">
          <button className="primary" onClick={() => setSettingsOpen(false)}>
            Done
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className={`sheet-editor${controls ? '' : ' controls-hidden'}`}>
      {headerSlot ? createPortal(headerActions, headerSlot) : headerActions}
      {settingsModal && createPortal(settingsModal, document.body)}
      {confirmClose &&
        createPortal(
          <div className="se-backdrop" onClick={() => setConfirmClose(false)}>
            <div className="se-modal" role="alertdialog" aria-modal="true" aria-labelledby="se-confirm-title" onClick={(e) => e.stopPropagation()}>
              <h2 id="se-confirm-title">Discard unsaved changes?</h2>
              <p className="se-modal-text">You have changes to “{ex.title}” that aren't saved.</p>
              <div className="se-modal-actions">
                <button autoFocus onClick={() => setConfirmClose(false)}>
                  Cancel
                </button>
                <button className="danger" onClick={onClose}>
                  Discard
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
      <div className="se-toolbar" role="toolbar" aria-label="Note value and articulation">
        <div className="se-tb-group">
          {DURATIONS.map(({ d, label, name }) => (
            <button key={d} className="se-note" title={name} aria-label={name} aria-pressed={palette.duration === d} onClick={() => setRhythm({ duration: d })}>
              {label}
            </button>
          ))}
          <button
            className="se-note"
            title={`Dotted ${valueGlyph.name.toLowerCase()}`}
            aria-label="Dotted"
            aria-pressed={palette.dots === 1}
            onClick={() => setRhythm({ dots: palette.dots ? 0 : 1 })}
          >
            {valueGlyph.label}
            {DOT_GLYPH}
          </button>
          <span className="se-tuplet-anchor">
            <button
              className="se-tuplet"
              title={`${tupletN}-tuplet (long press to change)`}
              aria-label={`${tupletN}-tuplet`}
              aria-pressed={!!palette.tuplet}
              aria-haspopup="menu"
              onPointerDown={startTupletPress}
              onPointerUp={endTupletPress}
              onPointerLeave={cancelTupletPress}
              onPointerCancel={cancelTupletPress}
              onContextMenu={(e) => (e.preventDefault(), cancelTupletPress(), setTupletMenu(true))}
              onClick={(e) => e.detail === 0 && toggleTuplet()}
            >
              <TupletIcon n={tupletN} />
            </button>
            {tupletMenu && (
              <>
                <div className="se-popover-backdrop" onPointerDown={() => setTupletMenu(false)} />
                <div className="se-popover" role="menu" aria-label="Tuplet division">
                  {TUPLETS.map((n) => (
                    <button key={n} className="se-tuplet" aria-label={`${n}-tuplet`} role="menuitemradio" aria-checked={tupletN === n} aria-pressed={tupletN === n} onClick={() => pickTuplet(n)}>
                      <TupletIcon n={n} />
                    </button>
                  ))}
                </div>
              </>
            )}
          </span>
        </div>
        <span className="se-tb-sep" />
        <div className="se-tb-group">
          <span className="se-tb-label">{focusNote ? KIT[focusNote.instrument].label : 'Note'}</span>
          {(['accent', 'marcato'] as const).map((a) => (
            <button key={a} disabled={!focusNote} aria-pressed={focusNote?.accent === a}
              onClick={() => focusNote && change((e) => updateNote(e, cursor, focusNote.instrument, (n) => ({ ...n, accent: n.accent === a ? undefined : a, ghost: false })))}>
              {a === 'accent' ? '> accent' : '^ marcato'}
            </button>
          ))}
          <button disabled={!focusNote} aria-pressed={!!focusNote?.ghost}
            onClick={() => focusNote && change((e) => updateNote(e, cursor, focusNote.instrument, (n) => ({ ...n, ghost: !n.ghost, accent: undefined })))}>
            ( ) ghost
          </button>
        </div>
      </div>

      <div className="se-sheet" ref={sheet} style={{ minHeight: sheetMin }} onPointerDown={onPointerDown} onClick={onTap}>
        <div className="se-host" ref={host} />
        {barMarks.map((m, i) => (
          <div key={i} className={`se-barmark ${m.kind}`} style={{ left: m.x, top: m.y, width: m.w, height: m.h }}>
            <span>{m.label}</span>
          </div>
        ))}
        <div className="se-info">
          <span>
            Bar {cursor.measure + 1}/{ex.measures.length}
            {badBars > 0 && <span className="se-bad"> · {badBars} {badBars === 1 ? 'bar' : 'bars'} with wrong length</span>}
          </span>
          <button className="se-toggle" aria-expanded={controls} onClick={(e) => (e.stopPropagation(), toggleControls())}>
            {controls ? 'Hide controls ▾' : 'Show controls ▴'}
          </button>
        </div>
        {highlight && (
          <div
            className={`se-cursor voice-${cursor.voice}`}
            style={{ left: highlight.x - 4, top: highlight.y, width: highlight.w + 8, height: highlight.h }}
          />
        )}
      </div>

      {controls && (
        <div className="se-dock">
          <div className="se-palette">

            <div className="se-kit">
              {[{ name: '', drums: ['kick'] as Instrument[] }, ...KIT_GROUPS].map((g) => (
                <div key={g.name || 'kick'} className="se-kit-group">
                  {/* The kick stands alone without a title; the blank keeps its pad aligned with the others. */}
                  <span className="se-kit-name" aria-hidden={!g.name}>{g.name || '\u00a0'}</span>
                  <div className="se-kit-pads">
                    {g.drums.map((i) => (
                      <button key={i} className="se-pad" title={KIT[i].label} aria-pressed={!!beat?.notes.some((n) => n.instrument === i)} onPointerDown={(e) => onPadDown(e, i)} onClick={(e) => onPadClick(e, i)}>
                        <DrumIcon instrument={i} />
                        <span>{PAD_LABEL[i] ?? KIT[i].label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="se-group">
              <span className="se-label">Beat</span>
              {(['R', 'L', 'B'] as Sticking[]).map((s) => (
                <button key={s} disabled={!hasHands} aria-pressed={beat?.sticking === s}
                  onClick={() => change((e) => updateBeat(e, cursor, (b) => ({ ...b, sticking: b.sticking === s ? undefined : s })))}>
                  {s}
                </button>
              ))}
              {([1, 2, 3] as const).map((g) => (
                <button key={g} disabled={!hasHands} aria-pressed={beat?.grace === g}
                  onClick={() => change((e) => updateBeat(e, cursor, (b) => ({ ...b, grace: b.grace === g ? undefined : g })))}>
                  {['Flam', 'Drag', 'Ruff'][g - 1]}
                </button>
              ))}
              <button disabled={!hasHands} aria-pressed={!!beat?.tremolo}
                onClick={() => change((e) => updateBeat(e, cursor, (b) => ({ ...b, tremolo: b.tremolo ? undefined : 3 })))}>
                Buzz
              </button>
            </div>

            <div className="se-group">
              <span className="se-label">Move</span>
              <button className="se-big" onClick={goPrev}>◀</button>
              <button className="se-big primary" onClick={goNext}>Next ▶</button>
              <button onClick={() => change((e) => insertRestBefore(e, cursor, palette))}>Insert before</button>
              <button className="danger" disabled={!beat} onClick={del}>Delete beat</button>
              {voiceOf(ex.measures[cursor.measure], 1).length > 0 && (
                <button onClick={() => setCursor((c) => ({ ...c, voice: c.voice === 0 ? 1 : 0, beat: 0 }))}>
                  Switch to {cursor.voice === 0 ? 'feet voice' : 'hands voice'}
                </button>
              )}
            </div>

            <div className="se-group">
              <span className="se-label">Bar {cursor.measure + 1}</span>
              <button onClick={() => (change((e) => addBar(e, cursor.measure, true)), setCursor({ measure: cursor.measure + 1, voice: 0, beat: 0 }))}>Duplicate</button>
              <button onClick={() => (change((e) => addBar(e, cursor.measure, false)), setCursor({ measure: cursor.measure + 1, voice: 0, beat: 0 }))}>+ Empty bar</button>
              <button aria-pressed={!!ex.measures[cursor.measure].repeatStart} onClick={() => change((e) => updateMeasure(e, cursor.measure, (m) => ({ ...m, repeatStart: !m.repeatStart || undefined })))}>
                |: Repeat start
              </button>
              <button aria-pressed={!!ex.measures[cursor.measure].repeatEnd} onClick={() => change((e) => updateMeasure(e, cursor.measure, (m) => ({ ...m, repeatEnd: m.repeatEnd ? undefined : 2 })))}>
                :| Repeat end
              </button>
              <button onClick={() => (change((e) => clearBar(e, cursor.measure)), setCursor({ measure: cursor.measure, voice: 0, beat: 0 }))}>
                Clear bar
              </button>
              <button className="danger" onClick={() => (change((e) => deleteBar(e, cursor.measure)), setCursor({ measure: Math.max(0, cursor.measure - 1), voice: 0, beat: 0 }))}>
                Delete bar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
