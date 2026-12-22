// PROTOTYPE: the routines catalog (a grid of sheet thumbnails, like a files app), the exercise picker
// (a grid of notation thumbnails) and the bar above an opened routine. Shared by variants D and E.
import { useState } from 'react'
import type { Exercise } from '../exercise/model'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { type Api, count, type Routine } from './shared'
import { ExerciseThumb, SheetThumb } from './Sheet'

const TILE = 200

export function Catalog({ api, all, onOpen }: { api: Api; all: Exercise[]; onOpen: (id: string) => void }) {
  return (
    <div className="grid justify-items-center gap-x-4 gap-y-8 page-pad pb-24" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(13.5rem, 1fr))' }}>
      {api.routines.map((r) => (
        <button key={r.id} type="button" onClick={() => onOpen(r.id)} className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl p-2 active:bg-surface">
          <SheetThumb routine={r} all={all} width={TILE} />
          <span className="max-w-48 truncate font-semibold">{r.name || 'Untitled'}</span>
          <span className="-mt-2 text-sm text-fg-muted">{count(r)}</span>
        </button>
      ))}
      <button type="button" onClick={() => onOpen(api.create())} className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl p-2 active:bg-surface">
        <span
          className="flex items-center justify-center rounded-lg border-2 border-dashed border-border text-5xl text-fg-muted"
          style={{ width: TILE, height: (TILE * 297) / 210 }}
        >
          +
        </span>
        <span className="font-semibold">New routine</span>
      </button>
    </div>
  )
}

interface PickerProps {
  open: boolean
  onClose: () => void
  routine: Routine
  builtIn: Exercise[]
  own: Exercise[]
  onAdd: (ex: Exercise) => void
}

export function ExercisePicker({ open, onClose, routine, builtIn, own, onAdd }: PickerProps) {
  const [added, setAdded] = useState<Record<string, number>>({})
  const close = () => {
    setAdded({})
    onClose()
  }
  return (
    <Modal open={open} onClose={close} title={`Add to ${routine.name || 'routine'}`} className="max-w-3xl!">
      {[['Built-in', builtIn] as const, ['Mine', own] as const].map(([heading, list]) => (
        <section key={heading} className="flex flex-col gap-2">
          <h3 className="text-xs tracking-widest text-fg-muted uppercase">{heading}</h3>
          {list.length === 0 && <p className="text-fg-muted">Nothing yet.</p>}
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(14rem, 1fr))' }}>
            {list.map((ex) => (
              <button
                key={ex.id}
                type="button"
                className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl bg-surface-raised p-2"
                onClick={() => {
                  onAdd(ex)
                  setAdded((a) => ({ ...a, [ex.id]: (a[ex.id] ?? 0) + 1 }))
                }}
              >
                <ExerciseThumb exercise={ex} width={208} />
                <span className="text-sm font-semibold">{ex.title}</span>
                <span className="text-xs text-fg-muted">{added[ex.id] ? `Added ×${added[ex.id]}` : 'Tap to add'}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      <Button variant="primary" className="self-end px-5 py-3 font-semibold" onClick={close}>
        Done
      </Button>
    </Modal>
  )
}

export function RoutineBar({ api, routine, onBack }: { api: Api; routine: Routine; onBack: () => void }) {
  const [deleting, setDeleting] = useState(false)
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-2">
      <Button className="px-4 py-3" onClick={onBack}>
        ← Routines
      </Button>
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
      <Button variant="danger" className="px-4 py-3" onClick={() => setDeleting(true)}>
        Delete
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
              onBack()
            }}
          >
            Delete routine
          </Button>
        </div>
      </Modal>
    </header>
  )
}
