import { useRef } from 'react'
import type { FindExercise, Routine } from './model'
import { A4, RoutineSheet, SHEET_WIDTH } from './RoutineSheet'
import { canTellWhatIsSeen, useSeen } from './useSeen'

/**
 * The top of a routine's sheet in the shape of an A4 page, cut at the page's height and drawn live from
 * the notation. Nothing marks that more follows. A picture: what it shows is named beside it.
 *
 * Only what is seen is drawn: nothing until the thumbnail scrolls into view, and then only the items
 * that reach above the cut. From then on it stays drawn. Where the browser cannot tell what is in view,
 * the whole sheet is drawn and the page cuts it.
 */
export function SheetThumbnail({ routine, find, width }: { routine: Routine; find: FindExercise; width: number }) {
  const page = useRef<HTMLDivElement>(null)
  const seen = useSeen(page)
  return (
    <div ref={page} className="overflow-hidden rounded-lg bg-paper" style={{ width, height: width * A4 }}>
      {seen && (
        <div aria-hidden className="pointer-events-none origin-top-left" style={{ width: SHEET_WIDTH, transform: `scale(${width / SHEET_WIDTH})` }}>
          <RoutineSheet routine={routine} find={find} cut={canTellWhatIsSeen() ? SHEET_WIDTH * A4 : undefined} />
        </div>
      )}
    </div>
  )
}
