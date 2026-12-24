import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useMatch, useNavigate, useParams } from 'react-router'
import type { ExerciseStore } from '../exercise/store'
import { insteadOf, useOpened } from '../store/editing'
import type { Swap } from '../store/held'
import { SwapQuestion } from '../swap/SwapQuestion'
import { useSwapEditing } from '../swap/useSwapEditing'
import { type SwapAnswer, useSwapQuestion } from '../swap/useSwapQuestion'
import { Catalog } from './Catalog'
import { EditRoutine } from './EditRoutine'
import { copyRoutine, newRoutine, newRoutineId, type Routine, routineName } from './model'
import { CATALOG_PATH, editPath, inTab, OPEN_ROUTINE_ROUTE, practisePath, routinePath } from './paths'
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

/** A routine that was started and is not stored yet: a new one, or a copy. */
interface Started {
  routine: Routine
  /** The address it was started from. Cancel goes back there. */
  from: string
}

const NOT_STARTED = { routine: undefined, from: CATALOG_PATH }

/**
 * The id of the new routine that the Save of the open one has made, if it did because that one did not take
 * it (rules D10 and Y12). The tab may find that out only after the Save, on the read view it has led to.
 * It is forgotten when that is left.
 */
function useSavedAs(openId: string | undefined, routineStore: RoutineStore) {
  const [saved, setSaved] = useState<{ id: string; instead: string }>()
  if (saved && saved.id !== openId) setSaved(undefined)
  return { savedAs: saved && routineStore.find(saved.instead)?.id, onSaved: (id: string, instead: string) => setSaved({ id, instead }) }
}

/** The Routines tab: the catalog, and under their own addresses a routine's read view, its edit state and practising it. */
export function Routines({ routineStore, exerciseStore, practised }: Props) {
  const navigate = useNavigate()
  /**
   * The routine that was started last. It is kept here and nowhere else, not in the address and not in the
   * history, so a reload forgets a routine that was never saved.
   */
  const [started, setStarted] = useState<Started>()
  /** The routine that is open at this address, if one is. */
  const openId = useMatch(OPEN_ROUTINE_ROUTE)?.params.id
  /**
   * The answer to the swap question of the routine that is open. The read view and the edit state share it,
   * so that Edit does not ask again what the read view has just asked. It is kept like `started`, and
   * forgotten when the routine is left: opening it again asks again (rule W13).
   */
  const [answered, setAnswered] = useState<{ id: string; answer: SwapAnswer }>()
  if (answered && answered.id !== openId) setAnswered(undefined)
  const { savedAs, onSaved } = useSavedAs(openId, routineStore)
  const answering = { answer: answered?.answer, onAnswer: (id: string, answer: SwapAnswer) => setAnswered({ id, answer }) }

  /** Opens the edit state of a routine that is not stored yet. */
  const start = (made: Started, replace = false) => {
    setStarted(made)
    navigate(editPath(made.routine.id), { replace })
  }
  const create = () => start({ routine: newRoutine(newRoutineId()), from: CATALOG_PATH })
  // In place of the address it was opened at, so back does not lead there and makes no second copy.
  const startCopy = (copy: Routine, of: string) => start({ routine: copy, from: routinePath(of) }, true)

  return (
    <Routes>
      <Route index element={<Catalog routines={routineStore.listed} find={exerciseStore.find} onCreate={create} />} />
      <Route path={inTab(routinePath(':id'))} element={<EachRoutine draw={(id) => <ReadView id={id} routineStore={routineStore} exerciseStore={exerciseStore} savedAs={savedAs} {...answering} />} />} />
      <Route
        path={inTab(editPath(':id'))}
        element={
          <EachRoutine
            draw={(id) => (
              <EditState
                id={id}
                routineStore={routineStore}
                exerciseStore={exerciseStore}
                started={started?.routine.id === id ? started : NOT_STARTED}
                onCopy={startCopy}
                onSaved={onSaved}
                onLeave={() => setStarted(undefined)}
                {...answering}
              />
            )}
          />
        }
      />
      <Route path={inTab(practisePath(':id'))} element={<PractisePage routineStore={routineStore} practised={practised} />} />
      <Route path="*" element={toCatalog} />
    </Routes>
  )
}

/** The answer to the swap question of the routine that is open, and what keeps one. */
interface Answering {
  answer: SwapAnswer | undefined
  onAnswer: (id: string, answer: SwapAnswer) => void
}

/** What a swapped routine is called in the question about its swap: the name its tile shows (rule W2). */
const nameInCatalog = ({ account, device }: Swap<Routine>) => routineName((account ?? device).content)

/** Each routine gets a read view and an edit state of its own: going from one routine's to another's starts anew. */
function EachRoutine({ draw }: { draw: (id: string) => ReactNode }) {
  const { id = '' } = useParams()
  return <Fragment key={id}>{draw(id)}</Fragment>
}

interface RoutineAt extends Pick<Props, 'routineStore' | 'exerciseStore'>, Answering {
  id: string
}

interface ReadViewProps extends RoutineAt {
  /** The routine with this id was just saved, and that made a new one with this other id. */
  savedAs: string | undefined
}

/**
 * A stored routine's read view. Any other id is no address. After a Save that made a new routine it is that
 * one's read view that opens (rule D10).
 *
 * A swapped routine asks first which version to open (rule W13). “Open this device's” leads to the edit
 * state, which is where that version is shown. The answer that opens the read view is the account's
 * version, so it is the only one that holds here: coming back from the edit state of this device's version
 * asks again. A swap that arrives while the read view is open is asked about when the routine is opened
 * again.
 */
function ReadView({ id, routineStore, exerciseStore, savedAs, answer, onAnswer }: ReadViewProps) {
  const navigate = useNavigate()
  const { asked, discard } = useSwapQuestion('routine', id, answer?.open === 'accounts' ? answer : undefined)
  const [opening, setOpening] = useState(true)
  // There is nothing to ask, or no longer: it is answered, or the swap has ended. The read view is open from now on.
  if (opening && !asked) setOpening(false)
  if (savedAs) return <Navigate to={routinePath(savedAs)} replace />

  if (opening && asked) {
    const choose = (open: SwapAnswer['open']) => onAnswer(id, { device: asked.device, open })
    const openTheDevices = () => {
      choose('devices')
      navigate(editPath(id))
    }
    const close = () => navigate(CATALOG_PATH, { replace: true })
    return <SwapQuestion name={nameInCatalog(asked)} swap={asked} onOpenAccounts={() => choose('accounts')} onOpenDevices={openTheDevices} onDiscard={discard} onClose={close} />
  }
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

interface EditStateProps extends RoutineAt {
  /** The routine with this id, when it was just started. */
  started: Started | typeof NOT_STARTED
  /** Carries on with the edit state of a copy that was made of a routine. */
  onCopy: (copy: Routine, of: string) => void
  /** The routine `id` was saved. If it did not take that, it was stored under the id `instead`. */
  onSaved: (id: string, instead: string) => void
  /** Edit state is being left by one of its own buttons. */
  onLeave: () => void
}

/**
 * Edit state of a stored routine, or of the one just started. Any other id is no address. A routine with a
 * swap that no question can be asked about opens a copy of what its read view shows, in an edit state of its
 * own: saving that leaves both versions of the routine as they are (rule W13, as rule E11 for an exercise).
 *
 * A swapped routine asks first which version to open, unless its read view has asked, and a routine that
 * becomes swapped while its edit state is open asks there at once (rules W12 and W13: `useSwapEditing`).
 */
function EditState({ id, routineStore, exerciseStore, started, onCopy, onSaved, onLeave, answer, onAnswer }: EditStateProps) {
  const navigate = useNavigate()
  // The record as it was when edit state began: a save onto one that has arrived since is a conflict (rule Y12).
  const [opened, remember] = useOpened('routine', id)
  const [instead] = useState(() => insteadOf({ kind: 'routine', id }, newRoutineId))
  // The routine as it was then, too: a change from another tab does not reach into the editing.
  const swap = useSwapEditing('routine', id, {
    open: () => routineStore.findToEdit(id) ?? started.routine,
    from: (routine): Routine => routine,
    remember,
    answer,
    onAnswer: (given) => onAnswer(id, given),
  })
  const there = routineStore.find(id)
  if (swap.stage === 'nothing') return <CopyInstead of={there} onCopy={onCopy} />
  if (swap.stage === 'left') return toCatalog

  // Drawn together with what a Save or a delete has just stored. Otherwise a Save that is set aside would
  // show its question here for a moment, before the read view asks it.
  const leave = (to: string) => {
    onLeave()
    navigate(to, { flushSync: true })
  }
  const save = (routine: Routine, changed: boolean) => {
    routineStore.save(routine, { opened, changed, instead })
    onSaved(id, instead)
    leave(routinePath(id))
  }
  const remove = () => {
    routineStore.remove(id)
    leave(CATALOG_PATH)
  }
  // A routine that is not stored, and a swapped one with no account's version, have no read view to go back to.
  const cancel = () => leave(there ? routinePath(id) : started.from)

  const { question } = swap
  return (
    <>
      {question && <SwapQuestion name={nameInCatalog(question.swap)} {...question} />}
      {swap.stage === 'editing' && (
        // Keyed, so edit state starts anew when it is told to show another version.
        <EditRoutine
          key={swap.editing.round}
          initial={swap.editing.initial}
          onTopOf={swap.editing.onTopOf}
          exerciseStore={exerciseStore}
          isNew={opened === null}
          onSave={save}
          onDelete={remove}
          onCancel={cancel}
        />
      )}
    </>
  )
}

/** What an address leads to whose routine cannot be edited: a copy, when there is a routine to be seen (`of`), or else the catalog. */
function CopyInstead({ of, onCopy }: { of: Routine | undefined; onCopy: EditStateProps['onCopy'] }) {
  // One copy: this is drawn again before the address has changed, and strict mode runs every effect twice.
  const made = useRef(false)
  useEffect(() => {
    if (!of || made.current) return
    made.current = true
    onCopy(copyRoutine(of, newRoutineId()), of.id)
  })
  return of ? null : toCatalog
}
