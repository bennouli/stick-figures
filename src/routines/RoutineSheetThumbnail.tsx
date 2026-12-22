import { useRef } from 'react'
import type { FindExercise, Routine } from './model'
import { A4, RoutineSheet, SHEET_WIDTH } from './RoutineSheet'
import { ScaledPaper } from './ScaledPaper'
import { canTellWhatIsSeen, useSeen } from './useSeen'

/**
 * The top of a routine's sheet in the shape of an A4 page, cut at the page's height and drawn live from
 * the notation. Nothing marks that more follows. A picture: what it shows is named beside it.
 *
 * Only what is seen is drawn: nothing until the thumbnail scrolls into view, and then only the items
 * that reach above the cut. From then on it stays drawn. Where the browser cannot tell what is in view,
 * the whole sheet is drawn and the page cuts it.
 */
export function RoutineSheetThumbnail({ routine, find, width }: { routine: Routine; find: FindExercise; width: number }) {
  const page = useRef<HTMLDivElement>(null)
  const seen = useSeen(page)
  return (
    <ScaledPaper ref={page} width={width} height={width * A4} drawnWidth={SHEET_WIDTH}>
      {seen && <RoutineSheet routine={routine} find={find} cut={canTellWhatIsSeen() ? SHEET_WIDTH * A4 : undefined} />}
    </ScaledPaper>
  )
}
