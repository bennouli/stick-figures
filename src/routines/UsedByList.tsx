import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'
import { type Routine, routineName } from './model'

interface Props extends Omit<ComponentProps<'ul'>, 'children'> {
  /** The routines that use the exercise in question. */
  usedBy: Routine[]
}

/**
 * The routines that use an exercise, by name: what a warning lists before the exercise is saved or deleted.
 * Many of them scroll inside the list, as high as the warning's `className` lets it get.
 */
export function UsedByList({ usedBy, className, ...props }: Props) {
  return (
    <ul className={cn('list-disc overflow-y-auto pl-5', className)} {...props}>
      {usedBy.map((routine) => (
        <li key={routine.id}>{routineName(routine)}</li>
      ))}
    </ul>
  )
}
