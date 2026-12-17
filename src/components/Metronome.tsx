import { useRef } from 'react'
import { MAX_BPM, MIN_BPM } from '../audio/metronome'
import { useMetronome } from '../audio/useMetronome'
import './Metronome.css'

const SUBDIVISIONS = [
  { value: 1, label: '♩', title: 'Viertel' },
  { value: 2, label: '♫', title: 'Achtel' },
  { value: 3, label: '3', title: 'Triolen' },
  { value: 4, label: '♬', title: 'Sechzehntel' },
]

/** Repeats an action while a button is held down, for fast BPM changes. */
function useRepeat(action: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const stop = () => clearTimeout(timer.current)
  const start = () => {
    action()
    const loop = (delay: number) => {
      timer.current = setTimeout(() => {
        action()
        loop(Math.max(40, delay * 0.85))
      }, delay)
    }
    loop(400)
  }
  return {
    onPointerDown: start,
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
  }
}

export function Metronome() {
  const m = useMetronome()
  const { bpm, beats, subdivision, accents, volume, subdivisionVolume } = m.settings
  const minus = useRepeat(() => m.nudgeBpm(-1))
  const plus = useRepeat(() => m.nudgeBpm(1))

  return (
    <section className="metronome">
      <div className="tempo">
        <div className="bpm-row">
          <button className="round" aria-label="Langsamer" {...minus}>
            −
          </button>
          <output className="bpm" aria-live="polite">
            {bpm}
            <small>BPM</small>
          </output>
          <button className="round" aria-label="Schneller" {...plus}>
            +
          </button>
        </div>
        <input
          type="range"
          min={MIN_BPM}
          max={MAX_BPM}
          value={bpm}
          onChange={(e) => m.setBpm(Number(e.target.value))}
          aria-label="Tempo"
        />
        <div className="row">
          <button className="tap" onPointerDown={m.tap}>
            Tap
          </button>
          <button className={`play ${m.running ? 'on' : ''}`} onClick={m.toggle}>
            {m.running ? 'Stop' : 'Start'}
          </button>
        </div>
      </div>

      <div className="bar">
        <div className="beats" style={{ gridTemplateColumns: `repeat(${Math.min(beats, 8)}, 1fr)` }}>
          {accents.map((level, i) => (
            <button
              key={i}
              className={`beat level-${level} ${m.position?.beat === i ? 'active' : ''}`}
              onClick={() => m.cycleAccent(i)}
              aria-label={`Schlag ${i + 1}: ${['stumm', 'normal', 'betont'][level]}`}
            >
              {i + 1}
              {subdivision > 1 && (
                <span className="subs">
                  {Array.from({ length: subdivision }, (_, s) => (
                    <i key={s} className={m.position?.beat === i && m.position.sub === s ? 'lit' : ''} />
                  ))}
                </span>
              )}
            </button>
          ))}
        </div>
        <p className="hint">Tippe auf einen Schlag: betont → normal → stumm</p>

        <div className="controls">
          <label>
            Schläge pro Takt
            <span className="stepper">
              <button onClick={() => m.setBeats(beats - 1)} aria-label="Weniger Schläge">
                −
              </button>
              <b>{beats}</b>
              <button onClick={() => m.setBeats(beats + 1)} aria-label="Mehr Schläge">
                +
              </button>
            </span>
          </label>

          <label>
            Unterteilung
            <span className="segmented">
              {SUBDIVISIONS.map((s) => (
                <button
                  key={s.value}
                  title={s.title}
                  aria-pressed={subdivision === s.value}
                  onClick={() => m.patch({ subdivision: s.value })}
                >
                  {s.label}
                </button>
              ))}
            </span>
          </label>

          <label>
            Lautstärke
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(e) => m.patch({ volume: Number(e.target.value) })}
            />
          </label>

          <label>
            Lautstärke Unterteilung
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={subdivisionVolume}
              disabled={subdivision === 1}
              onChange={(e) => m.patch({ subdivisionVolume: Number(e.target.value) })}
            />
          </label>
        </div>
      </div>
    </section>
  )
}
