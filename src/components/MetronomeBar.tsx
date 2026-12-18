import { useMetronomeContext } from '../audio/MetronomeContext'
import './MetronomeBar.css'

/** Compact metronome controls for views that show notation. */
export function MetronomeBar() {
  const m = useMetronomeContext()
  const { bpm, accents } = m.settings
  return (
    <div className="mbar">
      <button className={`mbar-play ${m.running ? 'on' : ''}`} onClick={m.toggle}>
        {m.running ? 'Stop' : 'Click'}
      </button>
      <button onClick={() => m.nudgeBpm(-5)} aria-label="5 BPM slower">
        −5
      </button>
      <button onClick={() => m.nudgeBpm(-1)} aria-label="1 BPM slower">
        −
      </button>
      <span className="mbar-bpm">
        {bpm}
        <small> BPM</small>
      </span>
      <button onClick={() => m.nudgeBpm(1)} aria-label="1 BPM faster">
        +
      </button>
      <button onClick={() => m.nudgeBpm(5)} aria-label="5 BPM faster">
        +5
      </button>
      <span className="mbar-dots" aria-hidden>
        {accents.map((_, i) => (
          <i key={i} className={m.position?.beat === i ? 'on' : ''} />
        ))}
      </span>
    </div>
  )
}
