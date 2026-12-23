/** A bar's natural widths, in px at the scale it was measured at. */
export interface BarWidths {
  /** Inside a line, after the bar before it. The first bar of a notation is never there: this is its width at the first line's start. */
  inLine: number
  /** As the first bar of a line, where it has a clef, and the first bar of all its time signature too. */
  atLineStart: number
}

/** What alphaTab's lines add to the bars on them, in px at the scale the bars were measured at. */
export interface LineExtras {
  /** What lies beside the staff, left and right together. */
  sides: number
  /** alphaTab's scale. It counts a line's length in whole units of it, so up to one unit of the host is lost. */
  scale: number
}

/**
 * The least width, in whole px, of a host in which alphaTab draws this notation with no bar pressed
 * together and no line of one bar but the last. alphaTab fills a line with as many bars as fit: so the
 * first line needs room for the first two bars, and every line after it for the bar it begins with and
 * the bar after that one.
 *
 * `bars` are the notation's bars in order. A notation of one bar needs that bar's width.
 */
export function leastWidth(bars: readonly BarWidths[], { sides, scale }: LineExtras): number {
  if (bars.length === 0) return 0
  // The first bar starts the first line, and in a host with room for it and the second, the second stands
  // beside it: the second bar never starts a line. Every bar after it may, wherever the lines before it
  // happen to break. It is then as wide as it is at a line's start, with the bar after it beside it, and
  // the last bar on a line of its own.
  const lines = bars.flatMap((bar, i) => (i === 1 ? [] : [bar.atLineStart + (bars[i + 1]?.inLine ?? 0)]))
  return Math.ceil(Math.max(...lines) + sides + scale)
}
