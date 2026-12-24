import type { ReactNode } from 'react'
import type { Exercise } from '../exercise/model'
import type { PlaybackControls } from '../playback/usePlayback'
import { ItemScore } from './ItemScore'
import type { RoutineItem } from './model'
import { A4, SHEET_MARGIN, SHEET_SCALE, SHEET_WIDTH } from './sheetLayout'

// What the routine sheet is made of. The paper while practising is made of the same, so that an item
// looks there as it does on the sheet: the same paper, the same type, the same size of notation, all in
// the same relation to the paper's width.

/** The sheet's margin below what is on it, in px: as much as above it. */
const MARGIN_BELOW = 32

interface PageProps {
  /** From `useSheetLayout`. */
  width: number | undefined
  /** The least height, in px. Without it, one A4 page of the paper's width. */
  leastHeight?: number
  /**
   * The least room below what is on the page, where a viewer asks for more than the page's own margin.
   * It is part of the page's height, so a page that is not full is no higher for it.
   */
  roomBelow?: number
  children: ReactNode
}

/**
 * The sheet's paper: `width` wide, as high as what is on it, and at least `leastHeight` high.
 * Until the width is known it is a blank page of the least width: what is on it would be laid out again
 * a moment later.
 */
export function SheetPage({ width, leastHeight, roomBelow = 0, children }: PageProps) {
  const page = width ?? SHEET_WIDTH
  return (
    // Long words in a name or a note break rather than reach out of the sheet.
    <article
      className="relative bg-paper pt-8 wrap-anywhere text-paper-fg"
      style={{ width: page, minHeight: leastHeight ?? page * A4, paddingInline: SHEET_MARGIN, paddingBottom: Math.max(MARGIN_BELOW, roomBelow) }}
    >
      <div className={width === undefined ? 'invisible' : undefined}>{children}</div>
    </article>
  )
}

interface ItemProps {
  /** The heading the item's name is: one level below the heading it stands under on its screen. */
  heading: 'h2' | 'h3'
  /** The item's place in the routine, counted from one. */
  number: number
  item: RoutineItem
  exercise: Exercise
  /** The tempo mark. */
  tempo: number
  /** The least width of the notation on this sheet, from `useSheetLayout`. */
  leastWidth: number | null | undefined
  /** Called each time the notation has been drawn and has its size. */
  onDrawn?: () => void
  /** Playback of the item's exercise, where it can be played. */
  playback?: Pick<PlaybackControls, 'state' | 'position'>
}

/** One routine item on the sheet: its number and the exercise's name, its note beside them, then the notation. */
export function SheetItem({ heading: Heading, number, item, exercise, tempo, leastWidth, onDrawn, playback }: ItemProps) {
  return (
    <>
      <div className="px-2">
        <Heading className="inline font-bold">
          {number}. {exercise.title}
        </Heading>
        {item.note && <span className="ml-3 text-sm text-paper-fg-muted italic">{item.note}</span>}
      </div>
      <ItemScore exercise={exercise} tempo={tempo} scale={SHEET_SCALE} leastWidth={leastWidth} onDrawn={onDrawn} playback={playback} />
    </>
  )
}
