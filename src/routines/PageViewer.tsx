import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { useRoom } from "./useRoom";
import { percent, type Size, type ZoomLevel } from "./zoom";
import {
  OverCorner,
  ROOM_FOR_ZOOM_CONTROL,
  ScrollbarProbe,
  ZoomControl,
} from "./ZoomControl";

/** What the scale follows: the room, or one of the fixed levels. */
type Zoom = "fit" | ZoomLevel;

/** The area's room as the page sees it: in the page's own px, so both change with the scale. */
export interface PageRoom {
  /**
   * The area's height, less a scrollbar's where the page is wider than the area and is scrolled sideways.
   * A page at least this high fills the area from top to bottom, and one no higher is not scrolled down.
   */
  height: number;
  /** How much to keep free below what is on the page, so that the zoom control never stays over its last line. */
  below: number;
}

interface Props {
  /** The page's width at full size, in px. */
  width: number;
  /** The scale at which the page fits the room, in this paper's sense of fitting. */
  fit: (room: Size) => number;
  /** What the selector calls that scale. */
  fitLabel: string;
  /** What the page shows. When it changes, the page is shown from its top left corner again. */
  showing?: string;
  /** The page at full size, given the room it is shown in. */
  children: (room: PageRoom) => ReactNode;
}

/**
 * A page in the paper's area, with the zoom control over the area's bottom right corner. The routine
 * sheet and the paper while practising are both shown with this.
 *
 * - It starts at the scale that fits the room, and follows the room from then on. A fixed level stays as
 *   it is. Nothing is stored: every entry starts fitted.
 * - A page smaller than the area is centred. A larger one is scrolled, in both directions.
 * - The page is always laid out at its own size and only then scaled, so the notation's lines break the
 *   same way at every scale, and so do the lines of its text. What is on the page keeps its relation to
 *   the page at every scale.
 * - Zooming keeps the place.
 *
 * It fills its parent, a flex container with a height.
 */
export function PageViewer({ width, fit, fitLabel, showing, children }: Props) {
  const area = useRef<HTMLDivElement>(null);
  const scrollbars = useRef<HTMLDivElement>(null);
  const { room, scrollbar } = useRoom(area, scrollbars);
  const [zoom, setZoom] = useState<Zoom>("fit");
  const scale = zoom === "fit" ? fit(room) : zoom / 100;
  // A page wider than the area brings the scrollbar for that, which takes its room from the area's height.
  // The area is the room and what the room leaves an upright scrollbar.
  const height = Math.max(
    0,
    room.height - (width * scale > room.width + scrollbar ? scrollbar : 0),
  );
  // Before `usePlace`: a place is found again in a box that already has its new size.
  const [box, page] = useHeightOnScreen();
  const [scroller, keepInView] = usePlace(showing);
  const change = (next: Zoom) => {
    // Only before a change that draws the page again: the place noted is put back by that drawing.
    if (next !== zoom) keepInView();
    setZoom(next);
  };

  return (
    <div ref={area} className="relative min-h-0 min-w-0 flex-1">
      <ScrollbarProbe ref={scrollbars} />
      {/* Isolated: the notation stacks its parts, and none of them may come to lie over the zoom control. */}
      {/* What is scrolled into view does not end up under the control either: the playhead, which the paper follows (rule H5). */}
      <div
        ref={scroller}
        className="absolute inset-0 isolate flex overflow-auto"
        style={{ scrollPaddingBottom: ROOM_FOR_ZOOM_CONTROL }}
      >
        {/*
          The page is scaled by a transform, which changes how large it is seen and not the room it takes.
          So it is in a box that takes the room of the scaled page, and the area scrolls over that. Its
          height is `useHeightOnScreen`'s.
          Not by `zoom`, which would scale the room as well: WebKit draws no zoomed text smaller than 9 px,
          so at a small scale a sheet's names and notes would stay large beside its notation, and wrap
          differently at every level.
          Not in a `ScaledPaper` either, which is a picture: cut at a height it is told, and not read out.
          Auto margins centre the box while it is smaller than the area and let go once it is larger.
          It clips and does not hide: below a scale of one the page as it is laid out is larger than the box,
          and a box that hides what overflows it can still be scrolled there.
        */}
        <div
          ref={box}
          className="m-auto shrink-0 overflow-clip rounded-md"
          style={{ width: width * scale }}
        >
          {/* The height is cut to a whole px, so that scaled it is never a hair more than the area's. */}
          <div
            ref={page}
            className="origin-top-left"
            style={{ width, transform: `scale(${scale})` }}
          >
            {children({
              height: Math.floor(height / scale),
              below: ROOM_FOR_ZOOM_CONTROL / scale,
            })}
          </div>
        </div>
      </div>
      <OverCorner scrollbar={scrollbar}>
        <ZoomControl
          shown={percent(scale)}
          level={zoom === "fit" ? undefined : zoom}
          onLevel={change}
          fitLabel={fitLabel}
          onFit={() => change("fit")}
        />
      </OverCorner>
    </div>
  );
}

/**
 * Keeps a box as high as the page inside it is on screen, scaled as it is. Gives the refs for the two.
 *
 * How high a page is depends on what is on it, and that changes without anything being drawn here: a
 * notation is drawn a moment after its row, and a row grows with it. So the height is read from the page:
 * after every drawing here, which is where the scale changes, and whenever the page's own height changes.
 * Both are before the next paint, so the box is never seen at another height than its page's.
 */
function useHeightOnScreen() {
  const box = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => fitHeight(box.current, page.current));
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() =>
      fitHeight(box.current, page.current),
    );
    observer.observe(page.current!);
    return () => observer.disconnect();
  }, []);
  return [box, page] as const;
}

function fitHeight(box: HTMLElement | null, page: HTMLElement | null) {
  if (box && page)
    box.style.height = `${page.getBoundingClientRect().height}px`;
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
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = 0;
    el.scrollLeft = 0;
  }, [showing]);
  // What is seen at the top and in the middle of the width, each as a part of the whole.
  const place = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    const at = place.current;
    if (!el || !at) return;
    place.current = null;
    el.scrollLeft = at.x * el.scrollWidth - el.clientWidth / 2;
    el.scrollTop = at.y * el.scrollHeight;
  });
  const note = () => {
    const el = scroller.current;
    if (!el || !el.scrollWidth || !el.scrollHeight) return;
    place.current = {
      x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
      y: el.scrollTop / el.scrollHeight,
    };
  };
  return [scroller, note] as const;
}
