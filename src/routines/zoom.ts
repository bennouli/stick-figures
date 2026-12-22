/** A width and a height in px. */
export interface Size {
  width: number
  height: number
}

/**
 * Fit to screen: the largest scale at which the whole page fits the room, in width and in height.
 * Cut to a thousandth, so that rounding to device pixels never makes the page a hair larger than the room.
 *
 * A room without a size is one that is not laid out or not measured yet. The page is then at full size.
 */
export function fitScale(room: Size, page: Size): number {
  if (room.width <= 0 || room.height <= 0) return 1
  return Math.floor(Math.min(room.width / page.width, room.height / page.height) * 1000) / 1000
}

/** The scales − and + move between and the selector offers, in percent. 100 is the sheet at its own size. */
export const ZOOM_LEVELS = [25, 50, 75, 100, 125, 150, 175, 200] as const
export type ZoomLevel = (typeof ZOOM_LEVELS)[number]

/** A scale as the whole percentage shown for it. − and + step from this number, so they always change it. */
export const percent = (scale: number) => Math.round(scale * 100)

/** The next level below a percentage, from wherever it is. None at or below the lowest level. */
export const lowerLevel = (from: number): ZoomLevel | undefined => ZOOM_LEVELS.filter((level) => level < from).at(-1)

/** The next level above a percentage, from wherever it is. None at or above the highest level. */
export const higherLevel = (from: number): ZoomLevel | undefined => ZOOM_LEVELS.find((level) => level > from)
