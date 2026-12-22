import { useState } from 'react'
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router'
import { Catalog } from './Catalog'
import { EditRoutine } from './EditRoutine'
import { newRoutine, newRoutineId, type Routine } from './model'
import { CATALOG_PATH, editPath, routinePath } from './paths'
import { ReadRoutine } from './ReadRoutine'
import type { RoutineStore } from './store'
import type { ExerciseStore } from '../exercise/store'

const toCatalog = <Navigate to={CATALOG_PATH} replace />

/** The Routines tab: the catalog, and under their own addresses a routine's read view and its edit state. */
export function Routines({ store, exercises }: { store: RoutineStore; exercises: ExerciseStore }) {
  const navigate = useNavigate()
  /**
   * The id of the routine the dashed tile has just started. It is kept here and nowhere else, not in the
   * address and not in the history, so a reload forgets a routine that was never saved.
   */
  const [started, setStarted] = useState<string>()

  const create = () => {
    const id = newRoutineId()
    setStarted(id)
    navigate(editPath(id))
  }

  return (
    <Routes>
      <Route index element={<Catalog routines={store.routines} find={exercises.find} onCreate={create} />} />
      <Route path=":id" element={<ReadPage store={store} exercises={exercises} />} />
      <Route path=":id/edit" element={<EditPage store={store} exercises={exercises} started={started} onLeave={() => setStarted(undefined)} />} />
      <Route path="*" element={toCatalog} />
    </Routes>
  )
}

/** A stored routine's read view. Any other id is no address. */
function ReadPage({ store, exercises }: { store: RoutineStore; exercises: ExerciseStore }) {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const routine = store.find(id)
  return routine ? <ReadRoutine routine={routine} find={exercises.find} onEdit={() => navigate(editPath(id))} /> : toCatalog
}

interface EditPageProps {
  store: RoutineStore
  exercises: ExerciseStore
  started: string | undefined
  /** Edit state is being left by one of its own buttons. */
  onLeave: () => void
}

/** Each routine gets an edit state of its own. */
function EditPage(props: EditPageProps) {
  const { id = '' } = useParams()
  return <EditState key={id} id={id} {...props} />
}

/** Edit state of a stored routine, or of the one just started. Any other id is no address. */
function EditState({ id, store, exercises, started, onLeave }: EditPageProps & { id: string }) {
  const navigate = useNavigate()
  // As it was when edit state began: a change from another tab does not reach into the editing.
  const [stored] = useState(() => store.find(id))
  const [initial] = useState(() => stored ?? (id === started ? newRoutine(id) : undefined))
  if (!initial) return toCatalog

  const leave = (to: string) => {
    onLeave()
    navigate(to)
  }
  const save = (routine: Routine) => {
    store.save(routine)
    leave(routinePath(id))
  }
  const remove = () => {
    store.remove(id)
    leave(CATALOG_PATH)
  }
  return <EditRoutine initial={initial} exercises={exercises} isNew={!stored} onSave={save} onDelete={remove} onCancel={() => leave(stored ? routinePath(id) : CATALOG_PATH)} />
}
