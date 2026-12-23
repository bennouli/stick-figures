import { useState } from 'react'
import { useLeastWidth } from '../components/leastWidths'
import { SCORE_FRAME_SIDES } from '../components/ScoreFrame'
import { type FindExercise, foundItems, type Routine } from './model'

/** The routine sheet's least width at full size. Notation that needs more makes the sheet wider. */
export const SHEET_WIDTH = 760
/**
 * An A4 page's height for a width of one. The sheet is at least that high and goes on below it without
 * page breaks; Fit to screen fits one such page, a thumbnail is cut to it, and while practising, paper
 * with nothing on it is no higher.
 */
export const A4 = 297 / 210
/** The scale the sheet's notation is drawn at. */
export const SHEET_SCALE = 1.2
/** The sheet's margin left and right of its items, in px. */
export const SHEET_MARGIN = 40

/**
 * How wide a routine's sheet is, and the least width of the notation on it: every score on the sheet
 * has the sheet's width, so the widest notation decides for all of them.
 * `leastWidth` is `undefined` while some notation is being measured. `width` is then what it last was,
 * and `undefined` if it was never known: an empty routine's is known at once.
 */
export function useSheetLayout(routine: Routine | undefined, find: FindExercise) {
  const exercises = routine ? foundItems(routine, find).map(({ exercise }) => exercise) : []
  const leastWidth = useLeastWidth(exercises, SHEET_SCALE)
  const width = leastWidth === undefined ? undefined : Math.max(SHEET_WIDTH, (leastWidth ?? 0) + SCORE_FRAME_SIDES + 2 * SHEET_MARGIN)
  const [last, setLast] = useState(width)
  if (width !== undefined && width !== last) setLast(width)
  return { leastWidth, width: width ?? last }
}

/**
 * The width of a routine's sheet at full size, in px: `SHEET_WIDTH`, or what its widest notation needs.
 * `SHEET_WIDTH` too until that is known, which takes a moment the first time a notation is shown. No
 * routine is a sheet nobody looks at yet: nothing is measured for it.
 */
export const useSheetWidth = (routine: Routine | undefined, find: FindExercise) => useSheetLayout(routine, find).width ?? SHEET_WIDTH
