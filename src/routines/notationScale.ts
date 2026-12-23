/** The scale the notation is drawn at while practising, where the paper is wide enough for it. */
export const FULL_SCALE = 1.5
/** The least width of the paper's inside at which a bar of the densest exercises is drawn in full at that scale. */
export const FULL_SCALE_WIDTH = 600
const SMALLEST_SCALE = 0.6
/** Scales come in steps, so that a paper changing its width by a few px does not draw the notation again. */
const STEP = 0.05

/**
 * The scale for notation on paper whose inside is `width` px wide. alphaTab gives a bar a line of its own
 * at least, and presses its notes together when the line is shorter than the bar: on a narrow paper the
 * notation is therefore drawn smaller, in proportion. A width of 0 is a paper not measured yet.
 */
export function notationScale(width: number) {
  if (width <= 0) return FULL_SCALE
  const steps = Math.floor((FULL_SCALE * width) / FULL_SCALE_WIDTH / STEP + 1e-9)
  return Math.min(FULL_SCALE, Math.max(SMALLEST_SCALE, Math.round(steps * STEP * 100) / 100))
}
