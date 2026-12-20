const S = 6.2 // staff space in px
const HEAD_W = S * 1.3 // Leland's notehead width
const GAP = S * 1.75
const BASE = 36 // notehead baseline
const STEM = S * 3.2
const BEAM = S * 0.5
const H = 42

/** A beamed group of n eighth notes with the tuplet number above, e.g. a triplet. */
export function TupletIcon({ n }: { n: number }) {
  const w = (n - 1) * GAP + HEAD_W + 2
  const stems = Array.from({ length: n }, (_, i) => 1 + i * GAP + HEAD_W - 0.55)
  const top = BASE - STEM
  return (
    <svg viewBox={`0 0 ${w} ${H}`} width={w} height={H} aria-hidden>
      {stems.map((sx, i) => (
        <g key={i}>
          <text x={1 + i * GAP} y={BASE} className="font-notation" fontSize={S * 4} fill="currentColor">
            {'\uE0A4'}
          </text>
          <line x1={sx} x2={sx} y1={BASE - 1} y2={top} stroke="currentColor" strokeWidth={1.1} />
        </g>
      ))}
      <rect x={stems[0] - 0.55} y={top} width={stems[n - 1] - stems[0] + 1.1} height={BEAM} fill="currentColor" />
      <text x={(stems[0] + stems[n - 1]) / 2} y={top - 3} textAnchor="middle" className="font-notation" fontSize={S * 2.7} fill="currentColor">
        {String.fromCharCode(0xe880 + n)}
      </text>
    </svg>
  )
}
