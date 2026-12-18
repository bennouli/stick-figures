import { lazy, Suspense, useState } from 'react'
import { MetronomeProvider } from './audio/MetronomeContext'
import { Exercises } from './components/Exercises'
import { Metronome } from './components/Metronome'
import { type GridDoc } from './editor/grid'
import { GridEditor } from './editor/GridEditor'
import { newSheetExercise } from './editor/sheet'
import type { Exercise } from './exercise/model'
import { type StoredExercise, useExercises } from './exercise/store'

type View = 'metronome' | 'exercises' | 'editor'
type Editing = { kind: 'grid'; doc: GridDoc } | { kind: 'sheet'; ex: Exercise }

// alphaTab is large; load the sheet editor on demand.
const SheetEditor = lazy(() => import('./editor/SheetEditor'))

const editingId = (e: Editing) => (e.kind === 'grid' ? e.doc.id : e.ex.id)

export default function App() {
  const [view, setView] = useState<View>('exercises')
  const [editing, setEditing] = useState<Editing | null>(null)
  const store = useExercises()

  const open = (e: Editing) => {
    setEditing(e)
    setView('editor')
  }

  const edit = (item: StoredExercise) => {
    if (item.source?.editor === 'grid') open({ kind: 'grid', doc: item.source.doc as GridDoc })
    else open({ kind: 'sheet', ex: item.exercise })
  }

  const editCopy = (ex: Exercise) =>
    open({
      kind: 'sheet',
      ex: { ...structuredClone(ex), id: `own-${Date.now().toString(36)}`, title: `${ex.title} (copy)`, builtIn: undefined },
    })

  const close = () => {
    setEditing(null)
    setView('exercises')
  }

  return (
    <MetronomeProvider>
      <div className="app">
        <header>
          <h1>Stick Figures</h1>
          <nav className="tabs">
            <button aria-pressed={view === 'exercises'} onClick={() => setView('exercises')}>
              Exercises
            </button>
            <button aria-pressed={view === 'metronome'} onClick={() => setView('metronome')}>
              Metronome
            </button>
            <button
              aria-pressed={view === 'editor'}
              onClick={() => (editing ? setView('editor') : open({ kind: 'sheet', ex: newSheetExercise() }))}
            >
              Editor
            </button>
          </nav>
          <span id="header-actions" className="header-actions" />
        </header>
        <main>
          {view === 'metronome' && <Metronome />}
          {view === 'exercises' && (
            <Exercises
              builtIn={store.builtIn}
              own={store.own}
              onEdit={edit}
              onEditCopy={editCopy}
              onDelete={store.remove}
            />
          )}
          {view === 'editor' && editing?.kind === 'grid' && (
            <GridEditor key={editingId(editing)} initial={editing.doc} onSave={store.save} onClose={close} />
          )}
          {view === 'editor' && editing?.kind === 'sheet' && (
            <Suspense fallback={<p style={{ padding: 'var(--page-pad)' }}>Loading editor…</p>}>
              <SheetEditor key={editingId(editing)} initial={editing.ex} onSave={store.save} onClose={close} />
            </Suspense>
          )}
        </main>
      </div>
    </MetronomeProvider>
  )
}
