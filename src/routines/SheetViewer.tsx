import { useLayoutEffect, useRef, useState } from 'react'
import type { FindExercise, Routine } from './model'
import { RoutineSheet } from './RoutineSheet'
import { A4, SHEET_WIDTH, useSheetWidth } from './sheetLayout'
import { useRoom } from './useRoom'
import { fitScale, percent, type Size, type ZoomLevel } from './zoom'
import { OverCorner, ScrollbarProbe, ZoomControl } from './ZoomControl'

/** What the scale follows: the room, or one of the fixed levels. */
type Zoom = 'fit' | ZoomLevel

/**
 * The routine sheet as a page in the paper's area, with the zoom control over the area's bottom right
 * corner. The read view and edit state both show the sheet with this, so both draw it by one rule.
 *
 * - The page is A4 in shape: at least one A4 page high, and one continuous sheet below that. It is as
 *   wide as the sheet is, which is wider than its least width where its notation needs that.
 * - It starts at Fit to screen, the largest scale at which one A4 page of the sheet's real width fits
 *   the area, and follows the area from then on. A fixed level stays as it is. Nothing is stored: every
 *   entry starts at Fit.
 * - A page smaller than the area is centred. A larger one is scrolled, in both directions.
 * - The sheet is always laid out at its own width and only then scaled, so the notation's lines break
 *   the same way at every scale.
 *
 * It fills its parent, a flex container with a height.
 */
export function SheetViewer({ routine, find }: { routine: Routine; find: FindExercise }) {
  const area = useRef<HTMLDivElement>(null)
  const scrollbars = useRef<HTMLDivElement>(null)
  const { room, scrollbar } = useRoom(area, scrollbars)
  const [zoom, setZoom] = useState<Zoom>('fit')
  // One page of the sheet at full size: what Fit to screen fits into the room.
  const width = useSheetWidth(routine, find) ?? SHEET_WIDTH
  const page: Size = { width, height: width * A4 }
  const scale = zoom === 'fit' ? fitScale(room, page) : zoom / 100
  const [scroller, keepInView] = useKeepInView()
  const change = (next: Zoom) => {
    // Only before a change that draws the page again: the place noted is put back by that drawing.
    if (next !== zoom) keepInView()
    setZoom(next)
  }

  return (
    <div ref={area} className="relative min-h-0 min-w-0 flex-1">
      <ScrollbarProbe ref={scrollbars} />
      {/* Isolated: the notation stacks its parts, and none of them may come to lie over the zoom control. */}
      <div ref={scroller} className="absolute inset-0 isolate flex overflow-auto">
        {/* Auto margins centre the page while it is smaller than the area and let go once it is larger. */}
        <div className="m-auto shrink-0 overflow-hidden rounded-lg">
          {/* zoom, unlike a transform, also scales the room the sheet takes, so the area can scroll. */}
          <div style={{ zoom: scale }}>
            <RoutineSheet routine={routine} find={find} />
          </div>
        </div>
      </div>
      <OverCorner scrollbar={scrollbar}>
        <ZoomControl shown={percent(scale)} level={zoom === 'fit' ? undefined : zoom} onLevel={change} onFit={() => change('fit')} />
      </OverCorner>
    </div>
  )
}

/**
 * Zooming keeps the place. Gives the ref for the scrolling area and a function to call before the scale
 * changes: it notes which part of the sheet is at the top of the area and which in the middle of its
 * width, and once the page is drawn at its new size they are there again. So the line being read stays
 * where it is, and the top of the sheet stays the top.
 */
function useKeepInView() {
  const scroller = useRef<HTMLDivElement>(null)
  // What is seen at the top and in the middle of the width, each as a part of the whole.
  const place = useRef<{ x: number; y: number } | null>(null)
  useLayoutEffect(() => {
    const el = scroller.current
    const at = place.current
    if (!el || !at) return
    place.current = null
    el.scrollLeft = at.x * el.scrollWidth - el.clientWidth / 2
    el.scrollTop = at.y * el.scrollHeight
  })
  const note = () => {
    const el = scroller.current
    if (!el || !el.scrollWidth || !el.scrollHeight) return
    place.current = { x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, y: el.scrollTop / el.scrollHeight }
  }
  return [scroller, note] as const
}
