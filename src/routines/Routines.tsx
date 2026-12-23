import { useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router'
import type { ExerciseStore } from '../exercise/store'
import { useOpened } from '../store/editing'
import { Catalog } from './Catalog'
import { EditRoutine } from './EditRoutine'
import { newRoutine, newRoutineId, type Routine } from './model'
import { CATALOG_PATH, editPath, inTab, practisePath, routinePath } from './paths'
import { Practise } from './Practise'
import type { Practised } from './practising'
import { ReadRoutine } from './ReadRoutine'
import type { RoutineStore } from './store'

const toCatalog = <Navigate to={CATALOG_PATH} replace />
/** Sent along when the read view starts a practice: the read view is then the step before it in the history. */
const FROM_READ_VIEW = { fromReadView: true }

interface Props {
  routineStore: RoutineStore
  exerciseStore: ExerciseStore
  /** What the practice at this address works from, when the address is one of a practice (`usePractisedAt`). */
  practised: Practised | undefined
}

/** The Routines tab: the catalog, and under their own addresses a routine's read view, its edit state and practising it. */
export function Routines({ routineStore, exerciseStore, practised }: Props) {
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
      <Route index element={<Catalog routines={routineStore.routines} find={exerciseStore.find} onCreate={create} />} />
      <Route path={inTab(routinePath(':id'))} element={<ReadPage routineStore={routineStore} exerciseStore={exerciseStore} />} />
      <Route path={inTab(editPath(':id'))} element={<EditPage routineStore={routineStore} exerciseStore={exerciseStore} started={started} onLeave={() => setStarted(undefined)} />} />
      <Route path={inTab(practisePath(':id'))} element={<PractisePage routineStore={routineStore} practised={practised} />} />
      <Route path="*" element={toCatalog} />
    </Routes>
  )
}

/** A stored routine's read view. Any other id is no address. */
function ReadPage({ routineStore, exerciseStore }: { routineStore: RoutineStore; exerciseStore: ExerciseStore }) {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const routine = routineStore.find(id)
  if (!routine) return toCatalog
  return <ReadRoutine routine={routine} find={exerciseStore.find} onEdit={() => navigate(editPath(id))} onPractise={() => navigate(practisePath(id), { state: FROM_READ_VIEW })} />
}

/**
 * Practising a routine, from what the practice works from. With no practice at this address, a stored
 * routine, which then has nothing to practise, shows its read view; any other id is no address.
 */
function PractisePage({ routineStore, practised }: Pick<Props, 'routineStore' | 'practised'>) {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { state } = useLocation()
  /**
   * To the read view in one step, with practice gone from the history, so the back button does not lead
   * into it again. That is a step back when the read view started the practice, as the back button does.
   */
  const leave = () => (state?.fromReadView ? navigate(-1) : navigate(routinePath(id), { replace: true }))
  if (practised) return <Practise key={id} routine={practised.routine} find={practised.find} onLeave={leave} onKeepRunning={(keepRunning) => routineStore.setKeepRunning(id, keepRunning)} />
  return routineStore.find(id) ? <Navigate to={routinePath(id)} replace /> : toCatalog
}

interface EditPageProps {
  routineStore: RoutineStore
  exerciseStore: ExerciseStore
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
function EditState({ id, routineStore, exerciseStore, started, onLeave }: EditPageProps & { id: string }) {
  const navigate = useNavigate()
  // As it was when edit state began: a change from another tab does not reach into the editing.
  const [stored] = useState(() => routineStore.find(id))
  const [initial] = useState(() => stored ?? (id === started ? newRoutine(id) : undefined))
  // The record as it was then, too: a save onto one that has arrived since is a conflict (rule Y12).
  const [opened] = useOpened('routine', id)
  if (!initial) return toCatalog

  const leave = (to: string) => {
    onLeave()
    navigate(to)
  }
  const save = (routine: Routine, changed: boolean) => {
    routineStore.save(routine, { opened, changed })
    leave(routinePath(id))
  }
  const remove = () => {
    routineStore.remove(id)
    leave(CATALOG_PATH)
  }
  return <EditRoutine initial={initial} exerciseStore={exerciseStore} isNew={!stored} onSave={save} onDelete={remove} onCancel={() => leave(stored ? routinePath(id) : CATALOG_PATH)} />
}
