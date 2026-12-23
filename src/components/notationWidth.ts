/** What alphaTab's lines add to the bars on them, in px at the scale the bars were measured at. */
export interface LineExtras {
  /** What a bar that starts a line other than the first is wider by: its clef. */
  lineStart: number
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
 * `bars` are the bars' natural widths in order, as on one endless line: the first has its clef and time
 * signature in it, the others stand inside a line. A notation of one bar needs that bar's width.
 */
export function leastWidth(bars: readonly number[], { lineStart, sides, scale }: LineExtras): number {
  if (bars.length === 0) return 0
  // Any bar may start a line, and then it has a clef. Only the first pair is always on the first line.
  const pairs = bars.slice(1).map((bar, i) => bars[i] + bar + (i === 0 ? 0 : lineStart))
  return Math.ceil(Math.max(bars[0], ...pairs) + sides + scale)
}
