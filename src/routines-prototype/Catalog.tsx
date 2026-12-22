// PROTOTYPE: the routines catalog (a grid of sheet thumbnails, like a files app), the exercise picker
// (a masonry grid of notation thumbnails, each as tall as its notation).
import { useState } from 'react'
import type { Exercise } from '../exercise/model'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { type Api, count, type Routine } from './shared'
import { ExerciseThumb, SheetThumb } from './Sheet'

const TILE = 200

export function Catalog({ api, all, onOpen, onCreate }: { api: Api; all: Exercise[]; onOpen: (id: string) => void; onCreate: () => void }) {
  return (
    <div className="grid justify-items-center gap-x-4 gap-y-8 page-pad pb-24" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(13.5rem, 1fr))' }}>
      {api.routines.map((r) => (
        <button key={r.id} type="button" onClick={() => onOpen(r.id)} className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl p-2 active:bg-surface">
          <SheetThumb routine={r} all={all} width={TILE} />
          <span className="max-w-48 truncate font-semibold">{r.name || 'Untitled'}</span>
          <span className="-mt-2 text-sm text-fg-muted">{count(r)}</span>
        </button>
      ))}
      <button type="button" onClick={onCreate} className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl p-2 active:bg-surface">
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
          <div className="columns-3 gap-3 stacked:columns-2">
            {list.map((ex) => (
              <button
                key={ex.id}
                type="button"
                className="mb-3 flex w-full cursor-pointer break-inside-avoid flex-col items-center gap-1 rounded-2xl bg-surface-raised p-2"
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
