import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router'
import { Button, buttonVariants } from '@/components/ui/button'
import { type FindExercise, type Routine, routineName } from './model'
import { CATALOG_PATH } from './paths'
import { RoutineSheet } from './RoutineSheet'

/** An opened routine: only its sheet, large, with the way back to the catalog and into edit state. */
export function ReadRoutine({ routine, find, onEdit }: { routine: Routine; find: FindExercise; onEdit: () => void }) {
  return (
    <div className="flex h-full flex-col gap-4 page-pad">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Link to={CATALOG_PATH} aria-label="Back to Routines" className={buttonVariants({ variant: 'secondary' })}>
          <ArrowLeft aria-hidden />
          Routines
        </Link>
        {/* The sheet below carries the heading. */}
        <p className="min-w-0 flex-1 truncate px-2 text-xl font-bold">{routineName(routine)}</p>
        <Button variant="secondary" onClick={onEdit}>
          Edit
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto w-fit overflow-hidden rounded-lg">
          <RoutineSheet routine={routine} find={find} />
        </div>
      </div>
    </div>
  )
}
