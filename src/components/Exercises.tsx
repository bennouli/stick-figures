import { useState } from 'react'
import { useMetronomeContext } from '../audio/MetronomeContext'
import type { Exercise } from '../exercise/model'
import type { StoredExercise } from '../exercise/store'
import { LazyScore as Score } from './LazyScore'
import { MetronomeBar } from './MetronomeBar'
import './Exercises.css'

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

  return (
    <div className="exercises">
      <nav className="ex-list">
        <h2>Built-in</h2>
        {builtIn.map((ex) => (
          <button key={ex.id} aria-pressed={ex.id === selected?.id} onClick={() => select(ex)}>
            {ex.title}
          </button>
        ))}
        <h2>Mine</h2>
        {own.length === 0 && <p className="muted">Nothing yet – create one in the editor.</p>}
        {own.map(({ exercise: ex }) => (
          <button key={ex.id} aria-pressed={ex.id === selected?.id} onClick={() => select(ex)}>
            {ex.title}
          </button>
        ))}
      </nav>

      {selected && (
        <article className="ex-detail">
          <header>
            <div>
              <h2>{selected.title}</h2>
              {selected.description && <p className="muted">{selected.description}</p>}
            </div>
            <div className="ex-actions">
              <button onClick={() => m.setBpm(selected.tempo.start)}>
                Start tempo {selected.tempo.start}
                {selected.tempo.target ? ` → goal ${selected.tempo.target}` : ''}
              </button>
              {ownItem && <button onClick={() => onEdit(ownItem)}>Edit</button>}
              {!ownItem && <button onClick={() => onEditCopy(selected)}>Edit a copy</button>}
              {ownItem && (
                <button className="danger" onClick={() => onDelete(selected.id)}>
                  Delete
                </button>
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
