// PROTOTYPE variant E: an opened routine is a compact list with the controls, beside a live preview of its sheet.
// The sheet is read-only here; all editing happens in the list.
import { useState } from 'react'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { ExercisePicker, RoutineBar } from './Catalog'
import type { Routine, VariantProps } from './shared'
import { ExerciseThumb, RoutineSheet } from './Sheet'

export function VariantE({ api, builtIn, own, routine, onBack }: VariantProps & { routine: Routine; onBack: () => void }) {
  const all = [...builtIn, ...own]
  const [picking, setPicking] = useState(false)
  const step = 'size-11 shrink-0 text-xl'
  return (
    <div className="flex h-full flex-col gap-4 page-pad">
      <RoutineBar api={api} routine={routine} onBack={onBack} />
      <div className="flex min-h-0 flex-1 gap-6 stacked:flex-col">
        <div className="min-h-0 shrink-0 overflow-auto rounded-lg stacked:max-h-96">
          {/* zoom, unlike a transform, also shrinks the space the sheet takes, so it can scroll */}
          <div style={{ zoom: 0.6 }}>
            <RoutineSheet routine={routine} all={all} />
          </div>
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto pb-24">
          {routine.items.length === 0 && <p className="rounded-2xl bg-surface px-6 py-8 text-center text-fg-muted">This routine is empty.</p>}
          {routine.items.map((item, i) => {
            const ex = all.find((e) => e.id === item.exerciseId)
            return (
              <div key={item.id} className="flex flex-col gap-2 rounded-2xl bg-surface p-3">
                <div className="flex items-center gap-3">
                  <span className="w-5 text-center text-fg-muted">{i + 1}</span>
                  {ex && <ExerciseThumb exercise={ex} width={110} />}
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
              </div>
            )
          })}
          <Button className="self-start px-5 py-3 font-semibold" onClick={() => setPicking(true)}>
            + Add exercises
          </Button>
        </div>
      </div>
      <ExercisePicker open={picking} onClose={() => setPicking(false)} routine={routine} builtIn={builtIn} own={own} onAdd={(ex) => api.add(routine.id, ex)} />
    </div>
  )
}
