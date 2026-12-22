// PROTOTYPE variant A: list and detail, like the Exercises page.
// Routines on the left, the chosen routine on the right. Exercises are picked in a dialog.
// Tempo and note are edited in the row. Reorder with up and down buttons. Deleting a routine asks first.
import { useState } from 'react'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { Modal } from '../ui/Modal'
import { Toggle } from '../ui/Toggle'
import { count, titleOf, type VariantProps } from './shared'

export function VariantA({ api, builtIn, own }: VariantProps) {
  const all = [...builtIn, ...own]
  const [selectedId, setSelectedId] = useState(api.routines[0]?.id)
  const routine = api.routines.find((r) => r.id === selectedId) ?? api.routines[0]
  const [picking, setPicking] = useState(false)
  const [added, setAdded] = useState<Record<string, number>>({})
  const [deleting, setDeleting] = useState(false)

  const step = 'size-11 text-xl'
  return (
    <div className="flex h-full gap-6 page-pad stacked:flex-col">
      <nav className="flex w-64 min-w-48 flex-col gap-1.5 overflow-y-auto stacked:w-auto stacked:shrink-0 stacked:flex-row stacked:items-center stacked:overflow-x-auto">
        {api.routines.map((r) => (
          <Toggle key={r.id} pressed={r.id === routine?.id} onClick={() => setSelectedId(r.id)} className="px-4 py-3 text-left stacked:whitespace-nowrap">
            <span className="block font-semibold">{r.name || 'Untitled'}</span>
            <span className="block text-sm opacity-70">{count(r)}</span>
          </Toggle>
        ))}
        <Button variant="primary" className="mt-3 px-4 py-3 font-semibold stacked:mt-0 stacked:whitespace-nowrap" onClick={() => setSelectedId(api.create())}>
          + New routine
        </Button>
      </nav>

      {!routine && <p className="text-fg-muted">No routines yet. Create your first one.</p>}
      {routine && (
        <article className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto pb-20">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <input
              aria-label="Routine name"
              value={routine.name}
              onChange={(e) => api.rename(routine.id, e.target.value)}
              placeholder="Routine name"
              className="min-w-0 flex-1 rounded-2xl bg-transparent px-3 py-2 text-2xl font-bold focus:bg-surface"
            />
            <div className="flex gap-2">
              <Button variant="primary" className="px-4 py-3 font-semibold" disabled={routine.items.length === 0}>
                Practise
              </Button>
              <Button variant="danger" className="px-4 py-3" onClick={() => setDeleting(true)}>
                Delete
              </Button>
            </div>
          </header>

          {routine.items.length === 0 && (
            <p className="rounded-2xl bg-surface px-6 py-8 text-center text-fg-muted">This routine is empty. Add its first exercise.</p>
          )}

          <ol className="flex flex-col gap-2">
            {routine.items.map((item, i) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface px-4 py-3">
                <span className="w-6 text-center text-fg-muted">{i + 1}</span>
                <div className="min-w-40 flex-1">
                  <p className="font-semibold">{titleOf(all, item.exerciseId)}</p>
                  <input
                    aria-label="Note"
                    value={item.note ?? ''}
                    onChange={(e) => api.setNote(routine.id, item.id, e.target.value)}
                    placeholder="Add a note"
                    className="mt-1 w-full rounded-lg bg-transparent py-1 text-sm text-fg-muted focus:bg-surface-raised focus:px-2 focus:text-fg"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <IconButton label="Slower" variant="raised" className={step} onClick={() => api.setTempo(routine.id, item.id, item.tempo - 5)}>
                    −
                  </IconButton>
                  <input
                    aria-label="Item tempo"
                    inputMode="numeric"
                    value={item.tempo}
                    onChange={(e) => api.setTempo(routine.id, item.id, Number(e.target.value) || 0)}
                    className="w-16 rounded-lg bg-transparent py-2 text-center text-lg font-semibold tabular-nums focus:bg-surface-raised"
                  />
                  <IconButton label="Faster" variant="raised" className={step} onClick={() => api.setTempo(routine.id, item.id, item.tempo + 5)}>
                    +
                  </IconButton>
                </div>
                <div className="flex items-center gap-1">
                  <IconButton label="Move up" variant="raised" className={step} disabled={i === 0} onClick={() => api.move(routine.id, i, i - 1)}>
                    ↑
                  </IconButton>
                  <IconButton
                    label="Move down"
                    variant="raised"
                    className={step}
                    disabled={i === routine.items.length - 1}
                    onClick={() => api.move(routine.id, i, i + 1)}
                  >
                    ↓
                  </IconButton>
                  <IconButton label="Remove from routine" variant="danger-raised" className={step} onClick={() => api.removeItem(routine.id, item.id)}>
                    ✕
                  </IconButton>
                </div>
              </li>
            ))}
          </ol>

          <Button
            className="self-start px-5 py-3 font-semibold"
            onClick={() => {
              setAdded({})
              setPicking(true)
            }}
          >
            + Add exercises
          </Button>

          <Modal open={picking} onClose={() => setPicking(false)} title={`Add to ${routine.name || 'routine'}`}>
            <div className="flex flex-col gap-1.5">
              {[
                ['Built-in', builtIn] as const,
                ['Mine', own] as const,
              ].map(([heading, list]) => (
                <div key={heading} className="flex flex-col gap-1.5">
                  <h3 className="mt-3 text-xs tracking-widest text-fg-muted uppercase">{heading}</h3>
                  {list.length === 0 && <p className="text-fg-muted">Nothing yet.</p>}
                  {list.map((ex) => (
                    <Button
                      key={ex.id}
                      variant="raised"
                      className="flex items-center justify-between gap-4 px-4 py-3 text-left"
                      onClick={() => {
                        api.add(routine.id, ex)
                        setAdded((a) => ({ ...a, [ex.id]: (a[ex.id] ?? 0) + 1 }))
                      }}
                    >
                      <span>{ex.title}</span>
                      <span className="text-sm text-fg-muted">{added[ex.id] ? `Added ×${added[ex.id]}` : `${ex.tempo.start} bpm`}</span>
                    </Button>
                  ))}
                </div>
              ))}
              <Button variant="primary" className="mt-4 px-4 py-3 font-semibold" onClick={() => setPicking(false)}>
                Done
              </Button>
            </div>
          </Modal>

          <Modal open={deleting} onClose={() => setDeleting(false)} title={`Delete "${routine.name}"?`} role="alertdialog">
            <p className="text-fg-muted">The routine and its {count(routine)} go. The exercises themselves stay.</p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="raised" className="px-4 py-3" onClick={() => setDeleting(false)}>
                Cancel
              </Button>
              <Button
                variant="danger-solid"
                className="px-4 py-3 font-semibold"
                onClick={() => {
                  api.remove(routine.id)
                  setDeleting(false)
                }}
              >
                Delete routine
              </Button>
            </div>
          </Modal>
        </article>
      )}
    </div>
  )
}
