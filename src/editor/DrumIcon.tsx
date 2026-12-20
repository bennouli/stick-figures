import type { Instrument } from '../exercise/model'

/**
 * How alphaTab draws each drum in the neutral percussion clef (from its default articulation table):
 * staff position in half-spaces from the top line (negative = above) and the SMuFL notehead.
 */
const NOTATION: Record<Instrument, { line: number; head: string }> = {
  kick: { line: 8, head: '\uE0A4' },
  hihatPedal: { line: 9, head: '\uE0A9' },
  snare: { line: 3, head: '\uE0A4' },
  snareRim: { line: 3, head: '\uE0DD' },
  snareCrossStick: { line: 3, head: '\uE0A9' },
  hihat: { line: -1, head: '\uE0A9' },
  hihatHalf: { line: -1, head: '\uE0F7' },
  hihatOpen: { line: -1, head: '\uE0B3' },
  tomHigh: { line: 2, head: '\uE0A4' },
  tomMid: { line: 4, head: '\uE0A4' },
  tomFloor: { line: 5, head: '\uE0A4' },
  ride: { line: 0, head: '\uE0A9' },
  rideBell: { line: 0, head: '\uE0DD' },
  crash: { line: -2, head: '\uE0F8' },
  crash2: { line: -1, head: '\uE0F8' },
  splash: { line: -2, head: '\uE0A9' },
  china: { line: -3, head: '\uE0F9' },
}

/** Where the stem meets the notehead, in staff spaces: 1.3 in Leland, other widths for the Bravura fallbacks. */
const STEM_X: Record<string, number> = { '\uE0DD': 1, '\uE0F7': 1, '\uE0F8': 1.54, '\uE0F9': 1.54 }

const S = 8 // staff space in px
const TOP = 30 // y of the top staff line
const W = 56
const H = 76

/** A tiny staff showing the drum's notehead at its position, as in the notation. */
export function DrumIcon({ instrument }: { instrument: Instrument }) {
  const { line, head } = NOTATION[instrument]
  const y = TOP + (line * S) / 2
  const x = 20
  const stem = x + S * (STEM_X[head] ?? 1.3) - 0.6
  const ledgers: number[] = []
  for (let l = -2; l >= line; l -= 2) ledgers.push(l)
  for (let l = 10; l <= line; l += 2) ledgers.push(l)
  return (
    <svg className="pointer-events-none block overflow-visible" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden>
      {[0, 2, 4, 6, 8].map((l) => (
        <line key={l} x1={2} x2={W - 2} y1={TOP + (l * S) / 2} y2={TOP + (l * S) / 2} strokeWidth={0.8} className="stroke-current opacity-45" />
      ))}
      {ledgers.map((l) => (
        <line key={`L${l}`} x1={x - 4} x2={x + S * 1.2 + 4} y1={TOP + (l * S) / 2} y2={TOP + (l * S) / 2} strokeWidth={0.8} className="stroke-current opacity-45" />
      ))}
      <text x={x} y={y} fontSize={S * 4} className="fill-current font-notation">
        {head}
      </text>
      <line x1={stem} x2={stem} y1={y - 1} y2={Math.max(1, y - S * 3.5)} strokeWidth={1.1} className="stroke-current" />
    </svg>
  )
}
