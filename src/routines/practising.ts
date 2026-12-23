import { matchPath } from 'react-router'
import { canPractise, type FindExercise, type Routine } from './model'
import { practisePath } from './paths'

/**
 * The routine that the address practises: a stored one with something to practise. Every other address
 * practises nothing, also the practise address of an empty routine. The app shell and the Routines tab
 * both ask here, so that the whole screen is taken exactly when the practise screen is shown.
 */
export function practisedAt(pathname: string, findRoutine: (id: string) => Routine | undefined, find: FindExercise) {
  const routine = findRoutine(matchPath(practisePath(':id'), pathname)?.params.id ?? '')
  return routine && canPractise(routine, find) ? routine : undefined
}
