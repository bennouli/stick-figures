import { MinusIcon, PlusIcon } from 'lucide-react'
import { type RefObject, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { FindExercise, Routine } from './model'
import { useCoveredBySidebar } from './coveredBySidebar'
import { A4, RoutineSheet, SHEET_WIDTH } from './RoutineSheet'
import { fitScale, higherLevel, lowerLevel, percent, type Size, ZOOM_LEVELS, type ZoomLevel } from './zoom'

/** One page of the routine sheet at full size: what Fit to screen fits into the room. */
const PAGE: Size = { width: SHEET_WIDTH, height: SHEET_WIDTH * A4 }
/** The room between the zoom control and the edges of the paper's area, in px. */
const EDGE = 12

/** What the scale follows: the room, or one of the fixed levels. */
type Zoom = 'fit' | ZoomLevel

/**
 * The routine sheet as a page in the paper's area, with the zoom control over the area's bottom right
 * corner. The read view and edit state both show the sheet with this, so both draw it by one rule.
 *
 * - The page is A4 in shape: at least one A4 page high, and one continuous sheet below that.
 * - It starts at Fit to screen, the largest scale at which one A4 page fits the area, and follows the
 *   area from then on. A fixed level stays as it is. Nothing is stored: every entry starts at Fit.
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
  const covered = useCoveredBySidebar()
  const [zoom, setZoom] = useState<Zoom>('fit')
  const scale = zoom === 'fit' ? fitScale(room, PAGE) : zoom / 100
  const [scroller, keepInView] = useKeepInView()

  return (
    <div ref={area} className="relative min-h-0 min-w-0 flex-1">
      {/* A box that always has scrollbars, to learn how much room this browser's scrollbars take. */}
      <div ref={scrollbars} aria-hidden className="invisible absolute size-16 overflow-scroll" />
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
      {/*
        Over the corner, but never over a scrollbar or under a floating sidebar. The control is pushed to the
        right by an auto margin, so where the area is too narrow for all that it stays at the left edge.
      */}
      <div className="pointer-events-none absolute inset-x-0 flex" style={{ bottom: scrollbar + EDGE, paddingLeft: EDGE, paddingRight: covered + scrollbar + EDGE }}>
        <ZoomControl
          zoom={zoom}
          shown={percent(scale)}
          onChange={(next) => {
            // Only before a change that draws the page again: the place noted is put back by that drawing.
            if (next !== zoom) keepInView()
            setZoom(next)
          }}
        />
      </div>
    </div>
  )
}

/**
 * −, the scale as a percentage, +. The steps go to the next level below and above the scale shown, and
 * the percentage opens the selector: Fit to screen and every level, with the current choice marked.
 */
function ZoomControl({ zoom, shown, onChange }: { zoom: Zoom; shown: number; onChange: (zoom: Zoom) => void }) {
  const lower = lowerLevel(shown)
  const higher = higherLevel(shown)
  return (
    <div role="group" aria-label="Zoom" className="pointer-events-auto ml-auto flex shrink-0 items-center gap-1 rounded-xl border border-border bg-surface p-1 shadow-lg">
      <Button variant="ghost" size="icon" aria-label="Zoom out" disabled={lower === undefined} onClick={() => lower && onChange(lower)}>
        <MinusIcon aria-hidden />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" aria-label={`Zoom ${shown} %, change`} className="min-w-16 tabular-nums" />}>{shown}&nbsp;%</DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="center" className="w-auto">
          <DropdownMenuRadioGroup value={zoom} onValueChange={onChange}>
            <DropdownMenuRadioItem value="fit" closeOnClick>
              Fit to screen
            </DropdownMenuRadioItem>
            <DropdownMenuSeparator />
            {ZOOM_LEVELS.map((level) => (
              <DropdownMenuRadioItem key={level} value={level} closeOnClick className="tabular-nums">
                {level}&nbsp;%
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button variant="ghost" size="icon" aria-label="Zoom in" disabled={higher === undefined} onClick={() => higher && onChange(higher)}>
        <PlusIcon aria-hidden />
      </Button>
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

/**
 * The room the paper's area has for a page, kept up to date, and how thick the browser's scrollbars
 * are. The room is the area less the room of an upright scrollbar, whether one is showing or not:
 * otherwise a page that fits would change the room it was fitted to once its sheet grows longer.
 * No size until the area is laid out.
 */
function useRoom(area: RefObject<HTMLElement | null>, scrollbars: RefObject<HTMLElement | null>) {
  const [measured, setMeasured] = useState({ room: { width: 0, height: 0 }, scrollbar: 0 })
  useLayoutEffect(() => {
    const el = area.current
    const probe = scrollbars.current
    if (!el || !probe) return
    const measure = () => {
      const scrollbar = Math.max(0, probe.offsetWidth - probe.clientWidth)
      const room = { width: el.clientWidth - scrollbar, height: el.clientHeight }
      setMeasured((was) => (was.scrollbar === scrollbar && was.room.width === room.width && was.room.height === room.height ? was : { room, scrollbar }))
    }
    // Measured before the first paint, so the page never shows at another scale first.
    measure()
    // And drawn again before the next paint when the area changes: a sidebar that turns out to float
    // gives the area its width back only after that first measure.
    const observer = new ResizeObserver(() => flushSync(measure))
    observer.observe(el)
    return () => observer.disconnect()
  }, [area, scrollbars])
  return measured
}
