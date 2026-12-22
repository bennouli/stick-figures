// PROTOTYPE route for the wayfinder ticket "Building a routine", round three.
// /routines is a catalog of routines drawn as sheet thumbnails. ?routine=<id> opens one as its sheet;
// &edit=1 is the explicit edit state. Routines live in memory and reset on reload.
// Earlier rounds (variants A to E) are in the branch history.
import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import type { ExerciseStore } from '../exercise/store'
import { Catalog } from './Catalog'
import { longExercise } from './longExercise'
import { OpenRoutine } from './OpenRoutine'
import { Practise } from './Practise'
import { useProtoRoutines } from './shared'

export function RoutinesPrototype({ store }: { store: ExerciseStore }) {
  const [params, setParams] = useSearchParams()
  const api = useProtoRoutines()
  // PROTOTYPE: one exercise that does not fit the screen, so practising can be tried with it.
  const builtIn = useMemo(() => [...store.builtIn, longExercise], [store.builtIn])
  const own = store.own.map((o) => o.exercise)
  const routine = api.routines.find((r) => r.id === params.get('routine'))
  const show = (id?: string, edit = false) => setParams(id ? (edit ? { routine: id, edit: '1' } : { routine: id }) : {})
  if (!routine) return <Catalog api={api} all={[...builtIn, ...own]} onOpen={show} onCreate={() => show(api.create(), true)} />
  // PROTOTYPE for the wayfinder ticket "Practising a routine": &practise=1, see Practise.tsx.
  if (params.has('practise') && routine.items.length > 0) return <Practise api={api} all={[...builtIn, ...own]} routine={routine} onDone={() => show(routine.id)} />
  return (
    <OpenRoutine
      api={api}
      builtIn={builtIn}
      own={own}
      routine={routine}
      editing={params.has('edit')}
      onEditing={(edit) => show(routine.id, edit)}
      onBack={() => show()}
      onPractise={() => setParams({ routine: routine.id, practise: '1' })}
    />
  )
}
