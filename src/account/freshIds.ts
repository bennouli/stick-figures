import { newExerciseId } from '../editor/sheet'
import { newRoutineId } from '../routines/model'
import { nameOf } from '../store/held'
import type { FreshId } from '../store/record'

const MAKERS = { exercise: newExerciseId, routine: newRoutineId }

/**
 * The ids for one step that makes the device forget its account (rule A17), handed in to it as a step makes
 * none itself. How many it needs is known only where it is carried out. A record that is asked for again gets
 * the same id again, so the step gives the same however often it is carried out.
 */
export function freshIds(): FreshId {
  const given = new Map<string, string>()
  return (swapped) => {
    const name = nameOf(swapped)
    const id = given.get(name) ?? MAKERS[swapped.kind]()
    given.set(name, id)
    return id
  }
}
