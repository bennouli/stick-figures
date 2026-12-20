import { clsx } from 'clsx'
import { lazy, Suspense, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { MetronomeProvider } from './audio/MetronomeContext'
import { Exercises } from './components/Exercises'
import { Metronome } from './components/Metronome'
import { HEADER_SLOT_ID } from './editor/HeaderActions'
import { copyExercise, newExerciseId, newSheetExercise } from './editor/sheet'
import { type ExerciseStore, useExercises } from './exercise/store'
import { buttonBase, buttonVariant } from './ui/buttonStyles'

// alphaTab is large; load the sheet editor on demand.
const SheetEditor = lazy(() => import('./editor/SheetEditor'))

const TABS = { exercises: '/exercises', metronome: '/metronome', editor: '/editor' }
type TabName = keyof typeof TABS

/** The app shell. Needs a data router around it, since the editor blocks navigation while it has unsaved changes. */
export default function App() {
  const store = useExercises()
  const { active, paths, resetTab } = useTabs()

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
            <Route path="/editor/:id" element={<EditorPage store={store} onClosed={() => resetTab('editor')} />} />
            <Route path="*" element={<Navigate to="/exercises" replace />} />
          </Routes>
        </main>
      </div>
    </MetronomeProvider>
  )
}

/** The tab for the current address, and the address each tab last showed, so a tab returns to it. */
function useTabs() {
  const { pathname, search } = useLocation()
  const path = pathname + search
  const active = pathname.split('/')[1]
  const [last, setLast] = useState({ path: '', paths: TABS })
  // Only a new address is remembered, so a tab that was reset stays reset until then.
  if (path !== last.path) setLast({ path, paths: active in TABS ? { ...last.paths, [active]: path } : last.paths })
  const resetTab = (tab: TabName) => setLast((l) => ({ ...l, paths: { ...l.paths, [tab]: TABS[tab] } }))
  return { active, paths: last.paths, resetTab }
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
      onEditCopy={(ex) => navigate(`/editor/${newExerciseId()}?copyOf=${ex.id}`)}
      onDelete={store.remove}
    />
  )
}

/** Gives a new exercise its id, so its address stays the same once it is saved. */
function NewExercise() {
  const [id] = useState(newExerciseId)
  return <Navigate to={`/editor/${id}`} replace />
}

interface EditorPageProps {
  store: ExerciseStore
  onClosed: () => void
}

function EditorPage(props: EditorPageProps) {
  const { id = '' } = useParams()
  return <EditExercise key={id} id={id} {...props} />
}

/**
 * Edits the saved exercise with this id. An id not saved yet is a new exercise, or a copy of `?copyOf`.
 * Every saved exercise opens in the sheet editor, including ones the removed grid editor made: their
 * compiled exercise is complete, and saving replaces the grid source with the sheet's.
 */
function EditExercise({ id, store, onClosed }: EditorPageProps & { id: string }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [initial] = useState(() => {
    const saved = store.find(id)
    if (saved) return saved
    const original = store.find(params.get('copyOf') ?? '')
    return original ? copyExercise(original, id) : newSheetExercise(id)
  })

  const close = () => {
    onClosed()
    navigate(`/exercises/${id}`)
  }

  return (
    <Suspense fallback={<p className="page-pad">Loading editor…</p>}>
      <SheetEditor initial={initial} onSave={store.save} onClose={close} />
    </Suspense>
  )
}
