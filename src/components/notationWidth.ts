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
 * together and no line of one bar but the last: what the widest two neighbouring bars need side by side.
 * alphaTab fills a line with as many bars as fit, so in a host that wide every line takes two at least.
 *
 * `bars` are the notation's bars in order. A notation of one bar needs that bar's width.
 */
export function leastWidth(bars: readonly BarWidths[], { sides, scale }: LineExtras): number {
  if (bars.length === 0) return 0
  // Every bar is taken to start a line. It is then as wide as it is at a line's start, and the bar after it,
  // if there is one, stands beside it. The second bar never starts one, as the first two share the first
  // line: it is counted all the same, so that any two neighbours fit side by side wherever they stand.
  const lines = bars.map((bar, i) => bar.atLineStart + (bars[i + 1]?.inLine ?? 0))
  return Math.ceil(Math.max(...lines) + sides + scale)
}
