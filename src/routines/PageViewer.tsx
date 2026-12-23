import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { useRoom } from './useRoom'
import { percent, type Size, type ZoomLevel } from './zoom'
import { OverCorner, ROOM_FOR_ZOOM_CONTROL, ScrollbarProbe, ZoomControl } from './ZoomControl'

/** What the scale follows: the room, or one of the fixed levels. */
type Zoom = 'fit' | ZoomLevel

/** The area's room as the page sees it: in the page's own px, so both change with the scale. */
export interface PageRoom {
  /**
   * The area's height, less a scrollbar's where the page is wider than the area and is scrolled sideways.
   * A page at least this high fills the area from top to bottom, and one no higher is not scrolled down.
   */
  height: number
  /** How much to keep free below what is on the page, so that the zoom control never stays over its last line. */
  below: number
}

interface Props {
  /** The page's width at full size, in px. */
  width: number
  /** The scale at which the page fits the room, in this paper's sense of fitting. */
  fit: (room: Size) => number
  /** What the selector calls that scale. */
  fitLabel: string
  /** What the page shows. When it changes, the page is shown from its top left corner again. */
  showing?: string
  /** The page at full size, given the room it is shown in. */
  children: (room: PageRoom) => ReactNode
}

/**
 * A page in the paper's area, with the zoom control over the area's bottom right corner. The routine
 * sheet and the paper while practising are both shown with this.
 *
 * - It starts at the scale that fits the room, and follows the room from then on. A fixed level stays as
 *   it is. Nothing is stored: every entry starts fitted.
 * - A page smaller than the area is centred. A larger one is scrolled, in both directions.
 * - The page is always laid out at its own size and only then scaled, so the notation's lines break the
 *   same way at every scale.
 * - Zooming keeps the place.
 *
 * It fills its parent, a flex container with a height.
 */
export function PageViewer({ width, fit, fitLabel, showing, children }: Props) {
  const area = useRef<HTMLDivElement>(null)
  const scrollbars = useRef<HTMLDivElement>(null)
  const { room, scrollbar } = useRoom(area, scrollbars)
  const [zoom, setZoom] = useState<Zoom>('fit')
  const scale = zoom === 'fit' ? fit(room) : zoom / 100
  // A page wider than the area brings the scrollbar for that, which takes its room from the area's height.
  // The area is the room and what the room leaves an upright scrollbar.
  const height = Math.max(0, room.height - (width * scale > room.width + scrollbar ? scrollbar : 0))
  const [scroller, keepInView] = usePlace(showing)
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
          {/* zoom, unlike a transform, also scales the room the page takes, so the area can scroll. */}
          {/* The height is cut to a whole px, so that scaled it is never a hair more than the area's. */}
          <div style={{ zoom: scale }}>{children({ height: Math.floor(height / scale), below: ROOM_FOR_ZOOM_CONTROL / scale })}</div>
        </div>
      </div>
      <OverCorner scrollbar={scrollbar}>
        <ZoomControl shown={percent(scale)} level={zoom === 'fit' ? undefined : zoom} onLevel={change} fitLabel={fitLabel} onFit={() => change('fit')} />
      </OverCorner>
    </div>
  )
}

/**
 * Where the page is scrolled to. Gives the ref for the scrolling area and a function to call before the
 * scale changes.
 *
 * - Zooming keeps the place: the function notes which part of the page is at the top of the area and
 *   which in the middle of its width, and once the page is drawn at its new size they are there again.
 *   So the line being read stays where it is, and the top of the page stays the top.
 * - When the page shows something else (`showing` changes), it is shown from its top left corner,
 *   wherever it was scrolled to before.
 */
function usePlace(showing: string | undefined) {
  const scroller = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    el.scrollTop = 0
    el.scrollLeft = 0
  }, [showing])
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
