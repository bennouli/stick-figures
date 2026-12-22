// PROTOTYPE: an opened routine: its sheet beside a list of its items. Both are read-only until Edit.
// Read-only rows show the notation thumbnail, "{n}. {exercise name}", the note if there is one, and the tempo by a faint metronome.
// Edit state is left with Save or Cancel; Cancel puts the routine back as it was. The edit rows are not designed yet.
import { clsx } from 'clsx'
import { useRef, useState } from 'react'
import type { Exercise } from '../exercise/model'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { Modal } from '../ui/Modal'
import { ExercisePicker } from './Catalog'
import { type Api, count, type Routine } from './shared'
import { ExerciseThumb, RoutineSheet } from './Sheet'

interface Props {
  api: Api
  builtIn: Exercise[]
  own: Exercise[]
  routine: Routine
  editing: boolean
  onEditing: (editing: boolean) => void
  onBack: () => void
}

export function OpenRoutine({ api, builtIn, own, routine, editing, onEditing, onBack }: Props) {
  const all = [...builtIn, ...own]
  // The routine as it was when edit state began, to put back on Cancel. A routine created just now starts empty.
  const [before, setBefore] = useState<Routine | undefined>(editing ? { ...routine, items: [] } : undefined)
  const edit = () => {
    setBefore(routine)
    onEditing(true)
  }
  const cancel = () => {
    if (before) api.replace(before)
    onEditing(false)
  }
  return (
    <div className="flex h-full flex-col gap-4 page-pad">
      {editing ? (
        <EditBar api={api} routine={routine} onSave={() => onEditing(false)} onCancel={cancel} onDeleted={onBack} />
      ) : (
        <header className="flex shrink-0 flex-wrap items-center gap-2">
          <Button className="px-4 py-3" onClick={onBack}>
            ← Routines
          </Button>
          <h2 className="min-w-0 flex-1 truncate px-2 text-xl font-bold">{routine.name || 'Untitled'}</h2>
          <Button className="px-5 py-3 font-semibold" onClick={edit}>
            Edit
          </Button>
          <Button variant="primary" className="px-5 py-3 font-semibold" disabled={routine.items.length === 0}>
            Practise
          </Button>
        </header>
      )}

      {editing ? (
        <EditBody api={api} builtIn={builtIn} own={own} all={all} routine={routine} />
      ) : (
        <div className="flex min-h-0 flex-1 gap-6 stacked:flex-col">
          <SheetPreview routine={routine} all={all} />
          <ol className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto pb-8">
            {routine.items.length === 0 && <li className="rounded-2xl bg-surface px-6 py-8 text-center text-fg-muted">This routine is empty.</li>}
            {routine.items.map((item, i) => {
              const ex = all.find((e) => e.id === item.exerciseId)
              return (
                <li key={item.id} className="flex items-center gap-4 rounded-2xl bg-surface p-3">
                  {ex && <ExerciseThumb exercise={ex} width={110} tempo={item.tempo} />}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {i + 1}. {ex?.title ?? 'Missing exercise'}
                    </p>
                    {item.note && <p className="mt-0.5 text-sm text-fg-muted">{item.note}</p>}
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5 text-lg font-semibold tabular-nums">
                    {item.tempo}
                    <MetronomeIcon />
                  </span>
                </li>
              )
            })}
          </ol>
        </div>
      )}
    </div>
  )
}

/** The sheet as a scrolling preview beside the list. */
function SheetPreview({ routine, all }: { routine: Routine; all: Exercise[] }) {
  return (
    <div className="min-h-0 shrink-0 overflow-auto rounded-lg stacked:max-h-96">
      {/* zoom, unlike a transform, also shrinks the space the sheet takes, so it can scroll */}
      <div style={{ zoom: 0.6 }}>
        <RoutineSheet routine={routine} all={all} />
      </div>
    </div>
  )
}

function MetronomeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 text-fg-muted opacity-60" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 3h6l4 18H5L9 3Z" />
      <path d="M6.2 16h11.6" />
      <path d="M12 16 17.5 5.5" />
    </svg>
  )
}

interface EditBarProps {
  api: Api
  routine: Routine
  onSave: () => void
  onCancel: () => void
  onDeleted: () => void
}

function EditBar({ api, routine, onSave, onCancel, onDeleted }: EditBarProps) {
  const [deleting, setDeleting] = useState(false)
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-2">
      <input
        aria-label="Routine name"
        value={routine.name}
        onChange={(e) => api.rename(routine.id, e.target.value)}
        placeholder="Routine name"
        className="min-w-0 flex-1 rounded-2xl bg-surface px-4 py-2.5 text-xl font-bold"
      />
      <Button variant="danger" className="px-4 py-3" onClick={() => setDeleting(true)}>
        Delete routine
      </Button>
      <Button className="px-5 py-3" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant="primary" className="px-5 py-3 font-semibold" onClick={onSave}>
        Save
      </Button>
      <Modal open={deleting} onClose={() => setDeleting(false)} title={`Delete "${routine.name}"?`} role="alertdialog">
        <p className="text-fg-muted">The routine and its {count(routine)} go. The exercises themselves stay.</p>
        <div className="flex justify-end gap-2">
          <Button variant="raised" className="px-4 py-3" onClick={() => setDeleting(false)}>
            Cancel
          </Button>
          <Button
            variant="danger-solid"
            className="px-4 py-3 font-semibold"
            onClick={() => {
              api.remove(routine.id)
              onDeleted()
            }}
          >
            Delete routine
          </Button>
        </div>
      </Modal>
    </header>
  )
}

function EditBody({ api, builtIn, own, all, routine }: { api: Api; builtIn: Exercise[]; own: Exercise[]; all: Exercise[]; routine: Routine }) {
  const [picking, setPicking] = useState(false)
  const [dragging, setDragging] = useState<string>()
  const list = useRef<HTMLOListElement>(null)

  /** While the handle is held, the row follows the pointer by taking the place of the row under it. */
  const drag = (y: number) => {
    if (!dragging || !list.current) return
    const from = routine.items.findIndex((i) => i.id === dragging)
    const to = [...list.current.children].findIndex((row) => {
      const box = row.getBoundingClientRect()
      return y >= box.top && y <= box.bottom
    })
    if (to !== -1 && to !== from) api.move(routine.id, from, to)
  }

  const step = 'size-11 shrink-0 text-xl'
  return (
    <div className="flex min-h-0 flex-1 gap-6 stacked:flex-col">
      <SheetPreview routine={routine} all={all} />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto pb-8">
        {routine.items.length === 0 && <p className="rounded-2xl bg-surface px-6 py-8 text-center text-fg-muted">This routine is empty.</p>}
        <ol ref={list} className="flex flex-col gap-2">
          {routine.items.map((item, i) => {
            const ex = all.find((e) => e.id === item.exerciseId)
            return (
              <li key={item.id} className={clsx('flex items-stretch rounded-2xl bg-surface', item.id === dragging && 'outline-2 outline-accent-ring')}>
                <span
                  role="button"
                  aria-label="Drag to reorder"
                  className="flex w-12 shrink-0 cursor-grab touch-none items-center justify-center text-2xl text-fg-muted select-none"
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
                <div className="flex min-w-0 flex-1 flex-col gap-1 py-3 pr-3">
                  <div className="flex items-center gap-3">
                    <span className="text-fg-muted">{i + 1}</span>
                    {ex && <ExerciseThumb exercise={ex} width={110} tempo={item.tempo} />}
                    <span className="min-w-0 flex-1 font-semibold">{ex?.title ?? 'Missing exercise'}</span>
                    <IconButton label="Slower" variant="raised" className={step} onClick={() => api.setTempo(routine.id, item.id, item.tempo - 5)}>
                      −
                    </IconButton>
                    <input
                      aria-label="Item tempo"
                      inputMode="numeric"
                      value={item.tempo}
                      onChange={(e) => api.setTempo(routine.id, item.id, Number(e.target.value) || 0)}
                      className="w-12 rounded-lg bg-transparent py-2 text-center text-lg font-semibold tabular-nums focus:bg-surface-raised"
                    />
                    <IconButton label="Faster" variant="raised" className={step} onClick={() => api.setTempo(routine.id, item.id, item.tempo + 5)}>
                      +
                    </IconButton>
                  </div>
                  <div className="flex items-center gap-1">
                    <input
                      aria-label="Note"
                      value={item.note ?? ''}
                      onChange={(e) => api.setNote(routine.id, item.id, e.target.value)}
                      placeholder="Add a note"
                      className="min-h-11 min-w-0 flex-1 rounded-lg bg-transparent px-2 text-sm text-fg-muted focus:bg-surface-raised focus:text-fg"
                    />
                    <IconButton label="Remove from routine" variant="danger-raised" className={step} onClick={() => api.removeItem(routine.id, item.id)}>
                      ✕
                    </IconButton>
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
        <Button className="self-start px-5 py-3 font-semibold" onClick={() => setPicking(true)}>
          + Add exercises
        </Button>
      </div>
      <ExercisePicker open={picking} onClose={() => setPicking(false)} routine={routine} builtIn={builtIn} own={own} onAdd={(ex) => api.add(routine.id, ex)} />
    </div>
  )
}
