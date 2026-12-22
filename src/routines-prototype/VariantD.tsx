// PROTOTYPE variant D: an opened routine is its sheet at full size, edited on the page.
// Each exercise's heading on the paper carries its item tempo, note, move and remove.
import { useState } from 'react'
import { ExercisePicker, RoutineBar } from './Catalog'
import type { Routine, VariantProps } from './shared'
import { PAGE_W, RoutineSheet } from './Sheet'

const paperButton = 'size-11 shrink-0 cursor-pointer rounded-xl bg-paper-subtle text-lg disabled:cursor-default disabled:opacity-30'

export function VariantD({ api, builtIn, own, routine, onBack }: VariantProps & { routine: Routine; onBack: () => void }) {
  const all = [...builtIn, ...own]
  const [picking, setPicking] = useState(false)
  const last = routine.items.length - 1
  return (
    <div className="flex h-full flex-col gap-4 page-pad">
      <RoutineBar api={api} routine={routine} onBack={onBack} />
      <div className="min-h-0 flex-1 overflow-auto pb-24">
        <div className="mx-auto overflow-hidden rounded-lg" style={{ width: PAGE_W }}>
          <RoutineSheet
            routine={routine}
            all={all}
            heading={(item, i, ex) => (
              <div className="flex flex-wrap items-center gap-1.5 px-2 pb-1">
                <span className="font-bold">
                  {i + 1}. {ex?.title ?? 'Missing exercise'}
                </span>
                <input
                  aria-label="Note"
                  value={item.note ?? ''}
                  onChange={(e) => api.setNote(routine.id, item.id, e.target.value)}
                  placeholder="Add a note"
                  className="min-h-11 min-w-32 flex-1 rounded-lg bg-transparent px-2 text-sm italic placeholder:text-paper-fg-muted focus:bg-paper-subtle"
                />
                <button type="button" aria-label="Slower" className={paperButton} onClick={() => api.setTempo(routine.id, item.id, item.tempo - 5)}>
                  −
                </button>
                <input
                  aria-label="Item tempo"
                  inputMode="numeric"
                  value={item.tempo}
                  onChange={(e) => api.setTempo(routine.id, item.id, Number(e.target.value) || 0)}
                  className="min-h-11 w-14 rounded-lg bg-transparent text-center font-bold tabular-nums focus:bg-paper-subtle"
                />
                <button type="button" aria-label="Faster" className={paperButton} onClick={() => api.setTempo(routine.id, item.id, item.tempo + 5)}>
                  +
                </button>
                <button type="button" aria-label="Move up" className={paperButton} disabled={i === 0} onClick={() => api.move(routine.id, i, i - 1)}>
                  ↑
                </button>
                <button type="button" aria-label="Move down" className={paperButton} disabled={i === last} onClick={() => api.move(routine.id, i, i + 1)}>
                  ↓
                </button>
                <button
                  type="button"
                  aria-label="Remove from routine"
                  className={`${paperButton} text-paper-danger`}
                  onClick={() => api.removeItem(routine.id, item.id)}
                >
                  ✕
                </button>
              </div>
            )}
            footer={
              <button
                type="button"
                onClick={() => setPicking(true)}
                className="mt-6 min-h-24 w-full cursor-pointer rounded-2xl border-2 border-dashed border-paper-fg-muted text-lg text-paper-fg-muted"
              >
                {routine.items.length === 0 ? '+ Add the first exercise' : '+ Add exercise'}
              </button>
            }
          />
        </div>
      </div>
      <ExercisePicker open={picking} onClose={() => setPicking(false)} routine={routine} builtIn={builtIn} own={own} onAdd={(ex) => api.add(routine.id, ex)} />
    </div>
  )
}
