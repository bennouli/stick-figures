// PROTOTYPE variant B: the exercise library beside the routine.
// Routines are chips along the top. Left: every exercise with a + and a sheet preview. Right: the routine.
// Reorder by dragging the handle. Tap a row to open its tempo slider and note. Deleting a routine is immediate, with Undo.
import { clsx } from 'clsx'
import { useRef, useState } from 'react'
import { MAX_BPM, MIN_BPM } from '../audio/metronome'
import { LazyScore as Score } from '../components/LazyScore'
import type { Exercise } from '../exercise/model'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { Toggle } from '../ui/Toggle'
import { type Routine, titleOf, type VariantProps } from './shared'

export function VariantB({ api, builtIn, own }: VariantProps) {
  const all = [...builtIn, ...own]
  const [selectedId, setSelectedId] = useState(api.routines[0]?.id)
  const routine = api.routines.find((r) => r.id === selectedId) ?? api.routines[0]
  const [preview, setPreview] = useState<Exercise | undefined>(all[0])
  const [openItem, setOpenItem] = useState<string>()
  const [undo, setUndo] = useState<{ routine: Routine; index: number }>()
  const [dragging, setDragging] = useState<string>()
  const list = useRef<HTMLOListElement>(null)

  /** While the handle is held, the row follows the pointer by swapping places with the row under it. */
  const drag = (y: number) => {
    if (!routine || !dragging || !list.current) return
    const rows = [...list.current.children]
    const from = routine.items.findIndex((i) => i.id === dragging)
    const to = rows.findIndex((row) => {
      const box = row.getBoundingClientRect()
      return y >= box.top && y <= box.bottom
    })
    if (to !== -1 && to !== from) api.move(routine.id, from, to)
  }

  return (
    <div className="flex h-full flex-col gap-4 page-pad">
      <nav className="flex shrink-0 items-center gap-1.5 overflow-x-auto">
        {api.routines.map((r) => (
          <Toggle key={r.id} pressed={r.id === routine?.id} onClick={() => setSelectedId(r.id)} className="px-4 py-2.5 whitespace-nowrap">
            {r.name || 'Untitled'} · {r.items.length}
          </Toggle>
        ))}
        <IconButton label="New routine" variant="primary" round className="size-11 shrink-0 text-xl" onClick={() => setSelectedId(api.create())}>
          +
        </IconButton>
      </nav>

      {undo && (
        <p className="flex shrink-0 items-center justify-between gap-4 rounded-2xl bg-surface-raised px-4 py-2">
          <span>Deleted "{undo.routine.name}".</span>
          <Button
            variant="primary"
            className="px-4 py-2 font-semibold"
            onClick={() => {
              api.restore(undo.routine, undo.index)
              setSelectedId(undo.routine.id)
              setUndo(undefined)
            }}
          >
            Undo
          </Button>
        </p>
      )}

      <div className="flex min-h-0 flex-1 gap-6 stacked:flex-col">
        <section className="flex min-h-0 w-2/5 flex-col gap-3 stacked:w-auto stacked:max-h-80">
          <h2 className="text-xs tracking-widest text-fg-muted uppercase">Exercises: tap + to add</h2>
          <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
            {all.map((ex) => (
              <li key={ex.id} className={clsx('flex items-center gap-2 rounded-2xl pl-4', ex.id === preview?.id ? 'bg-accent-selected' : 'bg-surface')}>
                <button type="button" className="min-h-12 flex-1 cursor-pointer text-left" onClick={() => setPreview(ex)}>
                  {ex.title}
                  <span className="ml-2 text-sm text-fg-muted">
                    {ex.tempo.start} bpm{ex.builtIn ? '' : ' · mine'}
                  </span>
                </button>
                <IconButton
                  label={`Add ${ex.title}`}
                  variant="raised"
                  className="m-1 size-11 text-xl"
                  disabled={!routine}
                  onClick={() => routine && api.add(routine.id, ex)}
                >
                  +
                </IconButton>
              </li>
            ))}
          </ul>
          {preview && (
            <div className="max-h-48 shrink-0 overflow-hidden rounded-2xl stacked:hidden">
              <Score exercise={preview} />
            </div>
          )}
        </section>

        {!routine && <p className="flex-1 text-fg-muted">No routines yet. Tap + above to create one.</p>}
        {routine && (
          <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
            <header className="flex items-center gap-2">
              <input
                aria-label="Routine name"
                value={routine.name}
                onChange={(e) => api.rename(routine.id, e.target.value)}
                placeholder="Routine name"
                className="min-w-0 flex-1 rounded-2xl bg-surface px-4 py-2.5 text-xl font-bold"
              />
              <Button variant="primary" className="px-4 py-3 font-semibold" disabled={routine.items.length === 0}>
                Practise
              </Button>
              <Button
                variant="danger"
                className="px-4 py-3"
                onClick={() => {
                  setUndo({ routine, index: api.routines.indexOf(routine) })
                  api.remove(routine.id)
                }}
              >
                Delete
              </Button>
            </header>

            {routine.items.length === 0 && (
              <p className="flex flex-1 items-center justify-center rounded-2xl border-2 border-dashed border-border px-6 text-center text-fg-muted">
                Empty routine. Tap + on an exercise to put it here.
              </p>
            )}

            <ol ref={list} className="flex min-h-0 flex-col gap-1.5 overflow-y-auto pb-20">
              {routine.items.map((item, i) => {
                const open = item.id === openItem
                return (
                  <li key={item.id} className={clsx('rounded-2xl bg-surface', item.id === dragging && 'outline-2 outline-accent-ring')}>
                    <div className="flex items-center gap-2">
                      <span
                        role="button"
                        aria-label="Drag to reorder"
                        className="flex min-h-12 w-11 cursor-grab touch-none items-center justify-center text-xl text-fg-muted select-none"
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId)
                          setDragging(item.id)
                        }}
                        onPointerMove={(e) => drag(e.clientY)}
                        onPointerUp={() => setDragging(undefined)}
                        onPointerCancel={() => setDragging(undefined)}
                      >
                        ⠿
                      </span>
                      <button
                        type="button"
                        className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 pr-4 text-left"
                        onClick={() => setOpenItem(open ? undefined : item.id)}
                      >
                        <span className="text-fg-muted">{i + 1}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{titleOf(all, item.exerciseId)}</span>
                          {item.note && !open && <span className="block truncate text-sm text-fg-muted">{item.note}</span>}
                        </span>
                        <span className="rounded-full bg-surface-raised px-3 py-1 font-semibold tabular-nums">{item.tempo}</span>
                      </button>
                    </div>
                    {open && (
                      <div className="flex flex-col gap-3 px-4 pb-4">
                        <label className="flex items-center gap-3">
                          <span className="text-sm text-fg-muted">Tempo</span>
                          <input
                            type="range"
                            min={MIN_BPM}
                            max={MAX_BPM}
                            value={item.tempo}
                            onChange={(e) => api.setTempo(routine.id, item.id, Number(e.target.value))}
                            className="min-h-11 flex-1 accent-accent"
                          />
                          <span className="w-10 text-right font-semibold tabular-nums">{item.tempo}</span>
                        </label>
                        <textarea
                          aria-label="Note"
                          rows={2}
                          value={item.note ?? ''}
                          onChange={(e) => api.setNote(routine.id, item.id, e.target.value)}
                          placeholder="Note for this exercise in this routine"
                          className="rounded-xl bg-surface-raised px-3 py-2"
                        />
                        <Button variant="danger-raised" className="self-end px-4 py-2.5" onClick={() => api.removeItem(routine.id, item.id)}>
                          Remove from routine
                        </Button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ol>
          </section>
        )}
      </div>
    </div>
  )
}
