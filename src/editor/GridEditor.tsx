import { useMemo, useState } from 'react'
import { LazyScore as Score } from '../components/LazyScore'
import { MetronomeBar } from '../components/MetronomeBar'
import { KIT, type Sticking } from '../exercise/model'
import type { StoredExercise } from '../exercise/store'
import {
  type CellState,
  emptyBeat,
  emptyMeasure,
  type GridDoc,
  gridToExercise,
  resubdivide,
  type Step,
  countLabel,
  SUBDIVISIONS,
  subdivisionName,
} from './grid'
import './GridEditor.css'

const NEXT: Record<string, CellState | undefined> = {
  none: 'normal',
  normal: 'accent',
  accent: 'ghost',
  ghost: undefined,
}

const GRACE_LABEL = { 1: 'Flam', 2: 'Drag', 3: 'Ruff' } as const

interface Props {
  initial: GridDoc
  onSave: (item: StoredExercise) => void
  onClose: () => void
}

export function GridEditor({ initial, onSave, onClose }: Props) {
  const [doc, setDoc] = useState<GridDoc>(initial)
  const [bar, setBar] = useState(0)
  const [sel, setSel] = useState<{ beat: number; step: number } | null>(null)
  const [saved, setSaved] = useState(false)
  const exercise = useMemo(() => gridToExercise(doc), [doc])
  const measure = doc.measures[bar]

  const edit = (fn: (d: GridDoc) => GridDoc) => {
    setSaved(false)
    setDoc(fn)
  }

  const updateMeasure = (fn: (m: GridDoc['measures'][number]) => GridDoc['measures'][number]) =>
    edit((d) => ({ ...d, measures: d.measures.map((m, i) => (i === bar ? fn(m) : m)) }))

  const updateStep = (beat: number, step: number, fn: (s: Step) => Step) =>
    updateMeasure((m) => ({
      beats: m.beats.map((b, bi) =>
        bi !== beat ? b : { ...b, steps: b.steps.map((s, si) => (si === step ? fn(s) : s)) },
      ),
    }))

  const toggleCell = (beat: number, step: number, inst: keyof typeof KIT) =>
    updateStep(beat, step, (s) => {
      const next = NEXT[s.notes[inst] ?? 'none']
      const notes = { ...s.notes }
      if (next) notes[inst] = next
      else delete notes[inst]
      return { ...s, notes }
    })

  const setSubdivision = (beat: number, subdivision: number) => {
    setSel(null)
    updateMeasure((m) => ({ beats: m.beats.map((b, i) => (i === beat ? resubdivide(b, subdivision) : b)) }))
  }

  const setBeats = (n: number) => {
    const beats = Math.min(12, Math.max(1, n))
    setSel(null)
    edit((d) => ({
      ...d,
      timeSignature: { ...d.timeSignature, beats },
      measures: d.measures.map((m) => ({
        beats: Array.from({ length: beats }, (_, i) => m.beats[i] ?? emptyBeat(m.beats.at(-1)?.subdivision ?? 2)),
      })),
    }))
  }

  const setUnit = (unit: 4 | 8) => edit((d) => ({ ...d, timeSignature: { ...d.timeSignature, unit } }))

  const addBar = () => {
    edit((d) => ({
      ...d,
      measures: [...d.measures.slice(0, bar + 1), structuredClone(d.measures[bar]), ...d.measures.slice(bar + 1)],
    }))
    setBar(bar + 1)
  }

  const addEmptyBar = () => {
    edit((d) => ({ ...d, measures: [...d.measures, emptyMeasure(d.timeSignature, 2)] }))
    setBar(doc.measures.length)
  }

  const removeBar = () => {
    if (doc.measures.length === 1) return
    edit((d) => ({ ...d, measures: d.measures.filter((_, i) => i !== bar) }))
    setBar(Math.max(0, bar - 1))
  }

  const save = () => {
    onSave({ exercise, source: { editor: 'grid', doc } })
    setSaved(true)
  }

  const selStep = sel ? measure.beats[sel.beat]?.steps[sel.step] : undefined

  return (
    <div className="grid-editor">
      <div className="ge-top">
        <input
          className="ge-title"
          value={doc.title}
          onChange={(e) => edit((d) => ({ ...d, title: e.target.value }))}
          aria-label="Title"
        />
        <label>
          Time
          <span className="ge-inline">
            <button onClick={() => setBeats(doc.timeSignature.beats - 1)}>−</button>
            <b>
              {doc.timeSignature.beats}/{doc.timeSignature.unit}
            </b>
            <button onClick={() => setBeats(doc.timeSignature.beats + 1)}>+</button>
            <button onClick={() => setUnit(doc.timeSignature.unit === 4 ? 8 : 4)}>/{doc.timeSignature.unit === 4 ? 8 : 4}</button>
          </span>
        </label>
        <label>
          Start tempo
          <input
            type="number"
            min={20}
            max={300}
            value={doc.tempo}
            onChange={(e) => edit((d) => ({ ...d, tempo: Number(e.target.value) || 80 }))}
          />
        </label>
        <span className="ge-spacer" />
        <button className="primary" onClick={save}>
          {saved ? 'Saved ✓' : 'Save'}
        </button>
        <button onClick={onClose}>Close</button>
      </div>

      <div className="ge-bars">
        {doc.measures.map((_, i) => (
          <button key={i} aria-pressed={i === bar} onClick={() => (setBar(i), setSel(null))}>
            Bar {i + 1}
          </button>
        ))}
        <button onClick={addBar} title="Duplicate this bar">
          Duplicate
        </button>
        <button onClick={addEmptyBar}>+ Empty bar</button>
        <button onClick={removeBar} disabled={doc.measures.length === 1} className="danger">
          Delete bar
        </button>
      </div>

      <div className="ge-grid-wrap">
        <table className="ge-grid">
          <thead>
            <tr>
              <th />
              {measure.beats.map((b, bi) => (
                <th key={bi} colSpan={b.subdivision} className="ge-beat-head">
                  <select
                    value={b.subdivision}
                    onChange={(e) => setSubdivision(bi, Number(e.target.value))}
                    aria-label={`Subdivision of beat ${bi + 1}`}
                  >
                    {SUBDIVISIONS.map((s) => (
                      <option key={s} value={s}>
                        Beat {bi + 1}: {subdivisionName(s, doc.timeSignature.unit)}
                      </option>
                    ))}
                  </select>
                </th>
              ))}
            </tr>
            <tr>
              <th />
              {measure.beats.map((b, bi) =>
                b.steps.map((s, si) => (
                  <th key={`${bi}-${si}`} className={si === 0 ? 'beat-start' : ''}>
                    <button
                      className="ge-step"
                      aria-pressed={sel?.beat === bi && sel.step === si}
                      onClick={() => setSel(sel?.beat === bi && sel.step === si ? null : { beat: bi, step: si })}
                    >
                      <span className="ge-count">{countLabel(bi, si, b.subdivision)}</span>
                      <span className="ge-marks">
                        {s.sticking}
                        {s.grace ? GRACE_LABEL[s.grace][0].toLowerCase() : ''}
                        {s.tremolo ? 'z' : ''}
                      </span>
                    </button>
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {doc.rows.map((inst) => (
              <tr key={inst}>
                <th className="ge-row-head">{KIT[inst].label}</th>
                {measure.beats.map((b, bi) =>
                  b.steps.map((s, si) => {
                    const state = s.notes[inst]
                    return (
                      <td key={`${bi}-${si}`} className={si === 0 ? 'beat-start' : ''}>
                        <button
                          className={`ge-cell ${state ?? ''} ${sel?.beat === bi && sel.step === si ? 'sel' : ''}`}
                          onClick={() => toggleCell(bi, si, inst)}
                          aria-label={`${KIT[inst].label}, beat ${bi + 1}, step ${si + 1}: ${state ?? 'empty'}`}
                        >
                          {state === 'accent' ? '>' : state === 'ghost' ? '( )' : ''}
                        </button>
                      </td>
                    )
                  }),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="ge-tools">
        {sel && selStep ? (
          <>
            <span className="muted">
              Beat {sel.beat + 1}, step {sel.step + 1}:
            </span>
            <span className="ge-seg">
              {([undefined, 'R', 'L', 'B'] as (Sticking | undefined)[]).map((v) => (
                <button
                  key={v ?? '-'}
                  aria-pressed={selStep.sticking === v}
                  onClick={() => updateStep(sel.beat, sel.step, (s) => ({ ...s, sticking: v }))}
                >
                  {v ?? 'No sticking'}
                </button>
              ))}
            </span>
            <span className="ge-seg">
              {([undefined, 1, 2, 3] as const).map((v) => (
                <button
                  key={v ?? '-'}
                  aria-pressed={selStep.grace === v}
                  onClick={() => updateStep(sel.beat, sel.step, (s) => ({ ...s, grace: v }))}
                >
                  {v ? GRACE_LABEL[v] : 'No grace'}
                </button>
              ))}
            </span>
            <span className="ge-seg">
              <button
                aria-pressed={!!selStep.tremolo}
                onClick={() => updateStep(sel.beat, sel.step, (s) => ({ ...s, tremolo: s.tremolo ? undefined : 3 }))}
              >
                Buzz
              </button>
            </span>
          </>
        ) : (
          <span className="muted">
            Tap a cell: normal → accent → ghost → off. Tap a count (1, e, +, a…) above the grid to give that
            step a sticking, flam, drag or buzz. Each beat can have its own subdivision.
          </span>
        )}
      </div>

      <MetronomeBar />
      <Score exercise={exercise} scale={0.95} />
    </div>
  )
}
