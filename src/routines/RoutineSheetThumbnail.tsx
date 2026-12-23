import { useRef } from 'react'
import type { FindExercise, Routine } from './model'
import { RoutineSheet } from './RoutineSheet'
import { ScaledPaper } from './ScaledPaper'
import { A4, useSheetWidth } from './sheetLayout'
import { canTellWhatIsSeen, useSeen } from './useSeen'

/**
 * The top of a routine's sheet in the shape of an A4 page: the sheet at its real width, shrunk to the
 * thumbnail's, cut at the height of an A4 page of that width and drawn live from the notation. Nothing
 * marks that more follows. A picture: what it shows is named beside it.
 *
 * Only what is seen is drawn: nothing until the thumbnail scrolls into view, and then only the items
 * that reach above the cut. From then on it stays drawn. Where the browser cannot tell what is in view,
 * the whole sheet is drawn and the page cuts it. Measured, once the thumbnail is seen, is every item's
 * notation, also below the cut: the widest decides how wide the sheet is.
 */
export function RoutineSheetThumbnail({ routine, find, width }: { routine: Routine; find: FindExercise; width: number }) {
  const page = useRef<HTMLDivElement>(null)
  const seen = useSeen(page)
  const sheetWidth = useSheetWidth(seen ? routine : undefined, find)
  return (
    <ScaledPaper ref={page} width={width} height={width * A4} drawnWidth={sheetWidth}>
      {seen && <RoutineSheet routine={routine} find={find} cut={canTellWhatIsSeen() ? sheetWidth * A4 : undefined} />}
    </ScaledPaper>
  )
}
