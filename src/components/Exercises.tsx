import { clsx } from 'clsx'
import { useState } from 'react'
import { useMetronomeContext } from '../audio/MetronomeContext'
import type { Exercise } from '../exercise/model'
import type { StoredExercise } from '../exercise/store'
import { LazyScore as Score } from './LazyScore'
import { Button } from '../ui/Button'
import { Toggle } from '../ui/Toggle'
import { MetronomeBar } from './MetronomeBar'

interface Props {
  builtIn: Exercise[]
  own: StoredExercise[]
  onEdit: (item: StoredExercise) => void
  onEditCopy: (ex: Exercise) => void
  onDelete: (id: string) => void
}

export function Exercises({ builtIn, own, onEdit, onEditCopy, onDelete }: Props) {
  const all = [...builtIn, ...own.map((o) => o.exercise)]
  const [selectedId, setSelectedId] = useState(all[0]?.id)
  const selected = all.find((e) => e.id === selectedId) ?? all[0]
  const ownItem = own.find((o) => o.exercise.id === selected?.id)
  const m = useMetronomeContext()

  const select = (ex: Exercise) => {
    setSelectedId(ex.id)
    // Take over the exercise's time signature; keep the user's tempo.
    if (ex.timeSignature.beats !== m.settings.beats) m.setBeats(ex.timeSignature.beats)
  }

  const item = (ex: Exercise) => (
    <Toggle
      key={ex.id}
      pressed={ex.id === selected?.id}
      onClick={() => select(ex)}
      className="px-4 py-3.5 text-left portrait:whitespace-nowrap"
    >
      {ex.title}
    </Toggle>
  )

  return (
    <div className="flex h-full gap-6 page-pad portrait:flex-col">
      <nav className="flex w-64 min-w-48 flex-col gap-1.5 overflow-y-auto portrait:w-auto portrait:shrink-0 portrait:flex-row portrait:items-center portrait:overflow-x-auto">
        <ListHeading first>Built-in</ListHeading>
        {builtIn.map(item)}
        <ListHeading>Mine</ListHeading>
        {own.length === 0 && <p className="mt-1 text-fg-muted portrait:mt-0 portrait:whitespace-nowrap">Nothing yet – create one in the editor.</p>}
        {own.map(({ exercise }) => item(exercise))}
      </nav>

      {selected && (
        <article className="flex min-w-0 flex-1 flex-col gap-4">
          <header className="flex flex-wrap items-start justify-between gap-4 px-6 py-4">
            <div>
              <h2 className="text-2xl font-bold">{selected.title}</h2>
              {selected.description && <p className="mt-1 text-fg-muted">{selected.description}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="px-4 py-3" onClick={() => m.setBpm(selected.tempo.start)}>
                Start tempo {selected.tempo.start}
                {selected.tempo.target ? ` → goal ${selected.tempo.target}` : ''}
              </Button>
              {ownItem && (
                <Button className="px-4 py-3" onClick={() => onEdit(ownItem)}>
                  Edit
                </Button>
              )}
              {!ownItem && (
                <Button className="px-4 py-3" onClick={() => onEditCopy(selected)}>
                  Edit a copy
                </Button>
              )}
              {ownItem && (
                <Button variant="danger" className="px-4 py-3" onClick={() => onDelete(selected.id)}>
                  Delete
                </Button>
              )}
            </div>
          </header>
          <MetronomeBar />
          <Score exercise={selected} />
        </article>
      )}
    </div>
  )
}

function ListHeading({ first, children }: { first?: boolean; children: string }) {
  return (
    <h2 className={clsx('mb-1 text-xs tracking-widest text-fg-muted uppercase portrait:hidden', first ? 'mt-0' : 'mt-4')}>
      {children}
    </h2>
  )
}
