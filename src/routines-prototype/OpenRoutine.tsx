// PROTOTYPE: an opened routine. Outside edit state it is only its sheet, large, with Edit and Practise.
// Edit state puts a list of the items beside the sheet and is left with Save or Cancel; Cancel puts the routine back as it was.
// A row: drag handle (always on), notation thumbnail, "{n}. {exercise name}", the note with a pen button (or "Add note" with the pen),
// and the tempo with a faint metronome as a button that opens a popover to change it. The remove button is the prototype's own addition.
import { clsx } from 'clsx'
import { useRef, useState } from 'react'
import type { Exercise } from '../exercise/model'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { Modal } from '../ui/Modal'
import { Popover } from '../ui/Popover'
import { ExercisePicker } from './Catalog'
import { type Api, count, type Routine } from './shared'
import { ExerciseThumb, PAGE_W, RoutineSheet } from './Sheet'

interface Props {
  api: Api
  builtIn: Exercise[]
  own: Exercise[]
  routine: Routine
  editing: boolean
  onEditing: (editing: boolean) => void
  onBack: () => void
  onPractise: () => void
}

export function OpenRoutine({ api, builtIn, own, routine, editing, onEditing, onBack, onPractise }: Props) {
  const all = [...builtIn, ...own]
  // The routine as it was when edit state began, to put back on Cancel. A routine created just now starts empty.
  const [before, setBefore] = useState<Routine | undefined>(editing ? { ...routine, items: [] } : undefined)
  const edit = () => {
    setBefore(routine)
    onEditing(true)
  }
  const [asking, setAsking] = useState(false)
  const changed = before !== undefined && JSON.stringify(before) !== JSON.stringify(routine)
  const discard = () => {
    if (before) api.replace(before)
    setAsking(false)
    onEditing(false)
  }
  /** Cancel asks before it throws changes away; with nothing changed it just leaves. */
  const cancel = () => (changed ? setAsking(true) : onEditing(false))
  return (
    <div className="flex h-full flex-col gap-4 page-pad">
      <Modal open={asking} onClose={() => setAsking(false)} title="Discard your changes?" role="alertdialog">
        <p className="text-fg-muted">The routine goes back to how it was before you tapped Edit.</p>
        <div className="flex justify-end gap-2">
          <Button variant="raised" className="px-4 py-3" onClick={() => setAsking(false)}>
            Keep editing
          </Button>
          <Button variant="danger-solid" className="px-4 py-3 font-semibold" onClick={discard}>
            Discard
          </Button>
        </div>
      </Modal>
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
          <Button variant="primary" className="px-5 py-3 font-semibold" disabled={routine.items.length === 0} onClick={onPractise}>
            Practise
          </Button>
        </header>
      )}

      {editing ? (
        <EditBody api={api} builtIn={builtIn} own={own} all={all} routine={routine} />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto pb-8">
          <div className="mx-auto overflow-hidden rounded-lg" style={{ width: PAGE_W }}>
            <RoutineSheet routine={routine} all={all} />
          </div>
        </div>
      )}
    </div>
  )
}

/** The sheet as a scrolling preview beside the list. */
function SheetPreview({ routine, all }: { routine: Routine; all: Exercise[] }) {
  return (
    <div className="min-h-0 shrink-0 overflow-auto rounded-lg bg-paper stacked:max-h-96">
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
  const [tempoOf, setTempoOf] = useState<string>()
  const [noteOf, setNoteOf] = useState<string>()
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

  const step = 'min-h-12 min-w-14 px-3 text-lg font-semibold'
  return (
    <div className="flex min-h-0 flex-1 gap-6 stacked:flex-col">
      <SheetPreview routine={routine} all={all} />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto pb-32">
        {routine.items.length === 0 && <p className="rounded-2xl bg-surface px-6 py-8 text-center text-fg-muted">This routine is empty.</p>}
        <ol ref={list} className="flex flex-col gap-2">
          {routine.items.map((item, i) => {
            const ex = all.find((e) => e.id === item.exerciseId)
            return (
              <li key={item.id} className={clsx('flex items-start gap-3 rounded-2xl bg-surface py-3 pr-3', item.id === dragging && 'outline-2 outline-accent-ring')}>
                <span
                  role="button"
                  aria-label="Drag to reorder"
                  className="flex w-11 shrink-0 cursor-grab touch-none items-center justify-center self-stretch text-2xl text-fg-muted select-none"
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
                {ex && (
                  <div className="flex shrink-0 items-center self-stretch rounded-lg bg-paper">
                    <ExerciseThumb exercise={ex} width={110} tempo={item.tempo} />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="mt-1 font-semibold">
                    {i + 1}. {ex?.title ?? 'Missing exercise'}
                  </p>
                  {noteOf === item.id ? (
                    <input
                      aria-label="Note"
                      autoFocus
                      value={item.note ?? ''}
                      onChange={(e) => api.setNote(routine.id, item.id, e.target.value)}
                      onBlur={() => setNoteOf(undefined)}
                      onKeyDown={(e) => e.key === 'Enter' && setNoteOf(undefined)}
                      placeholder="Note for this exercise in this routine"
                      className="mt-1 min-h-11 w-full rounded-lg bg-surface-raised px-2 text-sm"
                    />
                  ) : item.note ? (
                    <div className="relative mt-2 rounded-xl bg-surface-raised py-2 pr-12 pl-3 text-sm text-fg-muted">
                      <p className="line-clamp-3">{item.note}</p>
                      <button
                        type="button"
                        aria-label="Edit note"
                        title="Edit note"
                        className="absolute right-1 bottom-1 flex size-9 cursor-pointer items-center justify-center rounded-full"
                        onClick={() => setNoteOf(item.id)}
                      >
                        <PenIcon />
                      </button>
                    </div>
                  ) : (
                    <Button variant="raised" className="mt-2 flex min-h-11 items-center gap-1.5 px-3" onClick={() => setNoteOf(item.id)}>
                      Add note
                      <PenIcon />
                    </Button>
                  )}
                </div>
                <div className="relative -mt-1 shrink-0">
                  <Button
                    variant="raised"
                    aria-label={`Tempo ${item.tempo}, change`}
                    aria-expanded={tempoOf === item.id}
                    className="flex min-h-11 items-center gap-1.5 px-3 tabular-nums"
                    onClick={() => setTempoOf(tempoOf === item.id ? undefined : item.id)}
                  >
                    {item.tempo}
                    <MetronomeIcon />
                  </Button>
                  <Popover open={tempoOf === item.id} onClose={() => setTempoOf(undefined)} aria-label="Item tempo" className="right-0! left-auto! items-center">
                    {[-5, -1].map((d) => (
                      <Button key={d} variant="raised" className={step} onClick={() => api.setTempo(routine.id, item.id, item.tempo + d)}>
                        {d}
                      </Button>
                    ))}
                    <span className="w-16 text-center text-2xl font-bold tabular-nums">{item.tempo}</span>
                    {[1, 5].map((d) => (
                      <Button key={d} variant="raised" className={step} onClick={() => api.setTempo(routine.id, item.id, item.tempo + d)}>
                        +{d}
                      </Button>
                    ))}
                  </Popover>
                </div>
                <IconButton label="Remove from routine" variant="danger-raised" className="-mt-1 size-11 shrink-0" onClick={() => api.removeItem(routine.id, item.id)}>
                  ✕
                </IconButton>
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

function PenIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-fg-muted opacity-60" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
      <path d="m13.5 6.5 4 4" />
    </svg>
  )
}
