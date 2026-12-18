import { lazy, Suspense, useState } from 'react'
import { MetronomeProvider } from './audio/MetronomeContext'
import { Exercises } from './components/Exercises'
import { Metronome } from './components/Metronome'
import { HEADER_SLOT_ID } from './editor/HeaderActions'
import { newSheetExercise } from './editor/sheet'
import type { Exercise } from './exercise/model'
import { type StoredExercise, useExercises } from './exercise/store'
import { Toggle } from './ui/Toggle'

type View = 'metronome' | 'exercises' | 'editor'

// alphaTab is large; load the sheet editor on demand.
const SheetEditor = lazy(() => import('./editor/SheetEditor'))

export default function App() {
  const [view, setView] = useState<View>('exercises')
  const [editing, setEditing] = useState<Exercise | null>(null)
  const store = useExercises()

  const open = (e: Exercise) => {
    setEditing(e)
    setView('editor')
  }

  // Every saved exercise opens in the sheet editor, including ones the removed
  // grid editor made: their compiled exercise is complete, and saving replaces
  // the grid source with the sheet's.
  const edit = (item: StoredExercise) => open(item.exercise)

  const editCopy = (ex: Exercise) =>
    open({ ...structuredClone(ex), id: `own-${Date.now().toString(36)}`, title: `${ex.title} (copy)`, builtIn: undefined })

  const close = () => {
    setEditing(null)
    setView('exercises')
  }

  return (
    <MetronomeProvider>
      <div className="flex h-full flex-col">
        <header className="flex flex-wrap items-center gap-4 page-px page-pt pb-4">
          <h1 className="text-xl font-bold">Stick Figures</h1>
          <nav className="ml-4 flex gap-1.5">
            <Tab pressed={view === 'exercises'} onClick={() => setView('exercises')}>
              Exercises
            </Tab>
            <Tab pressed={view === 'metronome'} onClick={() => setView('metronome')}>
              Metronome
            </Tab>
            <Tab
              pressed={view === 'editor'}
              onClick={() => (editing ? setView('editor') : open(newSheetExercise()))}
            >
              Editor
            </Tab>
          </nav>
          <span id={HEADER_SLOT_ID} className="contents" />
        </header>
        <main className="min-h-0 flex-1 overflow-auto">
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
          {view === 'editor' && editing && (
            <Suspense fallback={<p className="page-pad">Loading editor…</p>}>
              <SheetEditor key={editing.id} initial={editing} onSave={store.save} onClose={close} />
            </Suspense>
          )}
        </main>
      </div>
    </MetronomeProvider>
  )
}

function Tab(props: { pressed: boolean; onClick: () => void; children: string }) {
  return <Toggle tone="inverse" className="min-h-11 px-4 py-2.5 font-semibold" {...props} />
}
