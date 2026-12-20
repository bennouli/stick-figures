import { clsx } from 'clsx'
import { lazy, Suspense, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router'
import { MetronomeProvider, useMetronomeContext } from './audio/MetronomeContext'
import { Exercises } from './components/Exercises'
import { Metronome } from './components/Metronome'
import { HEADER_SLOT_ID } from './editor/HeaderActions'
import { copyExercise, newExerciseId, newSheetExercise } from './editor/sheet'
import { type ExerciseStore, useExercises } from './exercise/store'
import { buttonBase, buttonVariant } from './ui/buttonStyles'

// alphaTab is large; load the sheet editor on demand.
const SheetEditor = lazy(() => import('./editor/SheetEditor'))

const TABS = { exercises: '/exercises', metronome: '/metronome', editor: '/editor' }
/** Sent along when the editor closes, so the Editor tab starts a new exercise next time. */
const CLOSED_EDITOR = { closedEditor: true }

/** The app shell. Needs a data router around it, since the editor blocks navigation while it has unsaved changes. */
export default function App() {
  const store = useExercises()
  const { active, paths } = useTabs()

  return (
    <MetronomeProvider>
      <div className="flex h-full flex-col">
        <header className="flex flex-wrap items-center gap-4 page-px page-pt pb-4">
          <h1 className="text-xl font-bold">Stick Figures</h1>
          <nav className="ml-4 flex gap-1.5">
            <Tab to={paths.exercises} current={active === 'exercises'}>
              Exercises
            </Tab>
            <Tab to={paths.metronome} current={active === 'metronome'}>
              Metronome
            </Tab>
            <Tab to={paths.editor} current={active === 'editor'}>
              Editor
            </Tab>
          </nav>
          <span id={HEADER_SLOT_ID} className="contents" />
        </header>
        <main className="min-h-0 flex-1 overflow-auto">
          <Routes>
            <Route path="/exercises/:id?" element={<ExercisesPage store={store} />} />
            <Route path="/metronome" element={<Metronome />} />
            <Route path="/editor" element={<NewExercise />} />
            <Route path="/editor/:id" element={<EditorPage store={store} />} />
            <Route path="*" element={<Navigate to="/exercises" replace />} />
          </Routes>
        </main>
      </div>
    </MetronomeProvider>
  )
}

/** The tab for the current address, and the address each tab last showed, so a tab returns to it. */
function useTabs() {
  const { pathname, search, state } = useLocation()
  // Only the close itself counts, not coming back to the page it led to.
  const closed = useNavigationType() === 'PUSH' && state?.closedEditor
  const path = pathname + search
  const active = pathname.split('/')[1]
  const [last, setLast] = useState({ path: '', paths: TABS })
  if (path !== last.path) {
    const paths = closed ? { ...last.paths, editor: TABS.editor } : last.paths
    setLast({ path, paths: active in TABS ? { ...paths, [active]: path } : paths })
  }
  return { active, paths: last.paths }
}

/** Looks like a Toggle, but inverted when current, so it reads apart from selections. */
function Tab({ current, ...props }: { to: string; current: boolean; children: string }) {
  return (
    <Link
      aria-current={current ? 'page' : undefined}
      className={clsx(buttonBase, 'rounded-2xl min-h-11 px-4 py-2.5 font-semibold', current ? 'bg-fg text-bg' : buttonVariant('secondary'))}
      {...props}
    />
  )
}

function ExercisesPage({ store }: { store: ExerciseStore }) {
  const { id } = useParams()
  const navigate = useNavigate()
  return (
    <Exercises
      builtIn={store.builtIn}
      own={store.own}
      selectedId={id}
      // Browsing the list replaces the address, so back leaves the list instead of stepping through it.
      onSelect={(next) => navigate(`/exercises/${next}`, { replace: true })}
      onEdit={(item) => navigate(`/editor/${item.exercise.id}`)}
      onEditCopy={(ex) => navigate(editCopyPath(newExerciseId(), ex.id))}
      onDelete={store.remove}
    />
  )
}

const editCopyPath = (id: string, copyOf: string) => `/editor/${id}?copyOf=${copyOf}`

/** Gives a new exercise, or a copy, its id, so its address stays the same once it is saved. */
function NewExercise({ copyOf }: { copyOf?: string }) {
  const [id] = useState(newExerciseId)
  return <Navigate to={copyOf ? editCopyPath(id, copyOf) : `/editor/${id}`} replace />
}

/** Built-in exercises are read-only, so their address edits a copy. */
function EditorPage({ store }: { store: ExerciseStore }) {
  const { id = '' } = useParams()
  const builtIn = store.builtIn.some((e) => e.id === id)
  return builtIn ? <NewExercise copyOf={id} /> : <EditExercise key={id} id={id} store={store} />
}

/**
 * Edits the saved exercise with this id. An id not saved yet is a new exercise, or a copy of `?copyOf`.
 * Every saved exercise opens in the sheet editor, including ones the removed grid editor made: their
 * compiled exercise is complete, and saving replaces the grid source with the sheet's.
 */
function EditExercise({ id, store }: { id: string; store: ExerciseStore }) {
  const [params] = useSearchParams()
  const { setBeats } = useMetronomeContext()
  const original = store.find(params.get('copyOf') ?? '')
  const navigate = useNavigate()
  const [initial] = useState(() => store.find(id) ?? (original ? copyExercise(original, id) : newSheetExercise(id)))

  /** Back to the exercise, or to what an unsaved copy was made from. */
  const close = () => {
    const shown = store.find(id) ?? original
    // As when it is picked from the list.
    if (shown) setBeats(shown.timeSignature.beats)
    navigate(shown ? `/exercises/${shown.id}` : '/exercises', { state: CLOSED_EDITOR })
  }

  return (
    <Suspense fallback={<p className="page-pad">Loading editor…</p>}>
      <SheetEditor initial={initial} onSave={store.save} onClose={close} />
    </Suspense>
  )
}
