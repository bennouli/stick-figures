// PROTOTYPE variant C: every routine on one page, each a horizontal strip of cards.
// No selection: all routines are visible at once. A card opens a dialog with a large tempo, the note, and move and remove.
// Exercises are added from a tray that opens under the strip. Deleting a routine asks in place.
import { useState } from 'react'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { count, titleOf, type VariantProps } from './shared'

export function VariantC({ api, builtIn, own }: VariantProps) {
  const all = [...builtIn, ...own]
  const [newName, setNewName] = useState('')
  const [adding, setAdding] = useState<string>()
  const [confirming, setConfirming] = useState<string>()
  const [editing, setEditing] = useState<{ rid: string; iid: string }>()

  const editRoutine = api.routines.find((r) => r.id === editing?.rid)
  const editIndex = editRoutine?.items.findIndex((i) => i.id === editing?.iid) ?? -1
  const editItem = editRoutine?.items[editIndex]

  const create = () => {
    setAdding(api.create(newName.trim() || 'New routine'))
    setNewName('')
  }

  const big = 'min-h-14 min-w-16 px-4 text-xl font-semibold'
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 page-pad pb-24">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          create()
        }}
      >
        <input
          aria-label="Name of the new routine"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Name a new routine…"
          className="min-w-0 flex-1 rounded-2xl bg-surface px-4 py-3"
        />
        <Button type="submit" variant="primary" className="px-5 py-3 font-semibold">
          Create
        </Button>
      </form>

      {api.routines.length === 0 && <p className="text-fg-muted">No routines yet. Name your first one above.</p>}

      {api.routines.map((r) => (
        <section key={r.id} className="flex flex-col gap-3 rounded-3xl bg-surface p-4">
          <header className="flex flex-wrap items-center gap-2">
            <input
              aria-label="Routine name"
              value={r.name}
              onChange={(e) => api.rename(r.id, e.target.value)}
              placeholder="Routine name"
              className="min-w-0 flex-1 rounded-xl bg-transparent px-2 py-2 text-xl font-bold focus:bg-surface-raised"
            />
            <span className="text-sm text-fg-muted">{count(r)}</span>
            {confirming === r.id ? (
              <>
                <span className="text-danger">Delete this routine?</span>
                <Button variant="danger-solid" className="px-4 py-2.5 font-semibold" onClick={() => api.remove(r.id)}>
                  Yes, delete
                </Button>
                <Button variant="raised" className="px-4 py-2.5" onClick={() => setConfirming(undefined)}>
                  Keep
                </Button>
              </>
            ) : (
              <>
                <Button variant="primary" className="px-4 py-2.5 font-semibold" disabled={r.items.length === 0}>
                  Practise
                </Button>
                <Button variant="danger-raised" className="px-4 py-2.5" onClick={() => setConfirming(r.id)}>
                  Delete
                </Button>
              </>
            )}
          </header>

          <ol className="flex gap-2 overflow-x-auto pb-2">
            {r.items.map((item, i) => (
              <li key={item.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => setEditing({ rid: r.id, iid: item.id })}
                  className="flex h-36 w-40 cursor-pointer flex-col rounded-2xl bg-surface-raised p-3 text-left"
                >
                  <span className="text-xs text-fg-muted">{i + 1}</span>
                  <span className="leading-tight font-semibold">{titleOf(all, item.exerciseId)}</span>
                  <span className="mt-1 line-clamp-2 text-xs text-fg-muted">{item.note}</span>
                  <span className="mt-auto text-2xl font-bold tabular-nums">
                    {item.tempo} <span className="text-xs font-normal text-fg-muted">bpm</span>
                  </span>
                </button>
              </li>
            ))}
            <li className="shrink-0">
              <button
                type="button"
                onClick={() => setAdding(adding === r.id ? undefined : r.id)}
                aria-expanded={adding === r.id}
                className="flex h-36 w-40 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-border text-fg-muted"
              >
                <span className="text-3xl">+</span>
                {r.items.length === 0 ? 'Add the first exercise' : 'Add exercise'}
              </button>
            </li>
          </ol>

          {adding === r.id && (
            <div className="flex flex-wrap gap-1.5 rounded-2xl bg-bg p-3">
              {all.map((ex) => (
                <Button key={ex.id} className="px-4 py-2.5" onClick={() => api.add(r.id, ex)}>
                  + {ex.title}
                </Button>
              ))}
              <Button variant="primary" className="ml-auto px-4 py-2.5 font-semibold" onClick={() => setAdding(undefined)}>
                Done
              </Button>
            </div>
          )}
        </section>
      ))}

      <Modal
        open={!!editItem}
        onClose={() => setEditing(undefined)}
        title={editItem ? `${editIndex + 1}. ${titleOf(all, editItem.exerciseId)}` : ''}
      >
        {editRoutine && editItem && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-center gap-2">
              {[-5, -1].map((d) => (
                <Button key={d} variant="raised" className={big} onClick={() => api.setTempo(editRoutine.id, editItem.id, editItem.tempo + d)}>
                  {d}
                </Button>
              ))}
              <span className="w-28 text-center text-5xl font-bold tabular-nums">{editItem.tempo}</span>
              {[1, 5].map((d) => (
                <Button key={d} variant="raised" className={big} onClick={() => api.setTempo(editRoutine.id, editItem.id, editItem.tempo + d)}>
                  +{d}
                </Button>
              ))}
            </div>
            <textarea
              aria-label="Note"
              rows={3}
              value={editItem.note ?? ''}
              onChange={(e) => api.setNote(editRoutine.id, editItem.id, e.target.value)}
              placeholder="Note for this exercise in this routine"
              className="rounded-xl bg-surface-raised px-3 py-2"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="raised"
                className="px-4 py-3"
                disabled={editIndex === 0}
                onClick={() => api.move(editRoutine.id, editIndex, editIndex - 1)}
              >
                ← Earlier
              </Button>
              <Button
                variant="raised"
                className="px-4 py-3"
                disabled={editIndex === editRoutine.items.length - 1}
                onClick={() => api.move(editRoutine.id, editIndex, editIndex + 1)}
              >
                Later →
              </Button>
              <Button
                variant="danger-raised"
                className="ml-auto px-4 py-3"
                onClick={() => {
                  api.removeItem(editRoutine.id, editItem.id)
                  setEditing(undefined)
                }}
              >
                Remove
              </Button>
              <Button variant="primary" className="px-4 py-3 font-semibold" onClick={() => setEditing(undefined)}>
                Done
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
