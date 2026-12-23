import { useState } from 'react'
import { matchPath } from 'react-router'
import { type FindExercise, foundItems, type Routine } from './model'
import { practisePath } from './paths'

/**
 * What a practice works from: the routine and its exercises as they were when the practice started (rule
 * E12). `find` finds the exercises of the routine's items as they were then, and no others.
 */
export interface Practised {
  routine: Routine
  find: FindExercise
}

/** What a practice that starts now works from. Nothing for a routine with nothing to practise: an empty one, or one whose items are all hidden. */
function practisedNow(routine: Routine, find: FindExercise): Practised | undefined {
  const exercises = new Map(foundItems(routine, find).map(({ exercise }) => [exercise.id, exercise]))
  return exercises.size > 0 ? { routine, find: (id) => exercises.get(id) } : undefined
}

/**
 * The practice that the address shows: of a stored routine with something to practise. Every other address
 * practises nothing, also the practise address of an empty routine.
 *
 * A practice starts when its address is entered, and lasts until the address is left. All that time it is
 * the routine and the exercises as they were at its start: a change that arrives meanwhile, from another
 * tab or from a sync run, neither moves nor ends it, also not the delete of the routine. The change shows
 * once practice is left. So leaving the address is the one way a practice ends, from inside and from
 * outside: whoever has to end one navigates away.
 *
 * Call it once, in the app shell, which hands the practice on to the Routines tab: the whole screen is
 * then taken exactly when the practise screen is shown.
 */
export function usePractisedAt(pathname: string, findRoutine: (id: string) => Routine | undefined, find: FindExercise): Practised | undefined {
  const id = matchPath(practisePath(':id'), pathname)?.params.id
  const [started, setStarted] = useState<Practised>()
  // An address that practises nothing has no id, and so no routine.
  const routine = id === undefined ? undefined : findRoutine(id)
  // The practice that was started for this address, or else one that starts now.
  const practised = started?.routine.id === id ? started : routine && practisedNow(routine, find)
  if (practised !== started) setStarted(practised)
  return practised
}
