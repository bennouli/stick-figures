import type { FindExercise, Routine } from './model'
import { A4, RoutineSheet, SHEET_WIDTH } from './RoutineSheet'

/**
 * The top of a routine's sheet in the shape of an A4 page, cut at the page's height and drawn live from
 * the notation. Nothing marks that more follows. A picture: what it shows is named beside it.
 */
export function SheetThumbnail({ routine, find, width }: { routine: Routine; find: FindExercise; width: number }) {
  return (
    <div className="overflow-hidden rounded-lg bg-paper" style={{ width, height: width * A4 }}>
      <div aria-hidden className="pointer-events-none origin-top-left" style={{ width: SHEET_WIDTH, transform: `scale(${width / SHEET_WIDTH})` }}>
        <RoutineSheet routine={routine} find={find} />
      </div>
    </div>
  )
}
