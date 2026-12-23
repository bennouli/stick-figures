import type { FindExercise, Routine } from './model'
import { PageViewer } from './PageViewer'
import { RoutineSheet } from './RoutineSheet'
import { A4, useSheetWidth } from './sheetLayout'
import { fitScale } from './zoom'

/**
 * The routine sheet as a page in the paper's area. The read view and edit state both show the sheet with
 * this, so both draw it by one rule.
 *
 * - The page is A4 in shape: at least one A4 page high, and one continuous sheet below that. It is as
 *   wide as the sheet is, which is wider than its least width where its notation needs that.
 * - It starts at Fit to screen, the largest scale at which one A4 page of the sheet's real width fits
 *   the area. The rest is the `PageViewer`'s.
 */
export function SheetViewer({ routine, find }: { routine: Routine; find: FindExercise }) {
  // One page of the sheet at full size: what Fit to screen fits into the room.
  const width = useSheetWidth(routine, find)
  return (
    <PageViewer width={width} fit={(room) => fitScale(room, { width, height: width * A4 })} fitLabel="Fit to screen">
      {(room) => <RoutineSheet routine={routine} find={find} roomBelow={room.below} />}
    </PageViewer>
  )
}
