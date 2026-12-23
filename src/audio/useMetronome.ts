import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  type AccentLevel,
  clampBpm,
  defaultSettings,
  Metronome,
  type MetronomeSettings,
} from './metronome'

const STORAGE_KEY = 'stick-figures.metronome'

function loadSettings(): MetronomeSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...defaultSettings, ...(JSON.parse(raw) as Partial<MetronomeSettings>) }
  } catch {
    // ignore corrupt storage
  }
  return defaultSettings
}

export interface Position {
  beat: number
  sub: number
}

/** A tempo and a bar length that the metronome is pointed at for a while, in place of the user's own. */
interface Pointing {
  bpm: number
  beats: number
}

/** The settings with this many beats per bar. The accents set so far stay, and a new beat is a normal one. */
function withBeats(s: MetronomeSettings, beats: number): MetronomeSettings {
  const n = Math.min(16, Math.max(1, beats))
  const accents = Array.from({ length: n }, (_, i): AccentLevel => s.accents[i] ?? (i === 0 ? 2 : 1))
  return { ...s, beats: n, accents }
}

export function useMetronome() {
  // The user's own settings: what is stored, and what the metronome goes back to once it is released.
  const [settings, setSettings] = useState<MetronomeSettings>(loadSettings)
  const [pointing, setPointing] = useState<Pointing | null>(null)
  /** What the metronome clicks at and shows. While it is pointed, the user's settings are left as they are. */
  const playedSettings = useMemo(() => (pointing ? withBeats({ ...settings, bpm: clampBpm(pointing.bpm) }, pointing.beats) : settings), [settings, pointing])
  const [running, setRunning] = useState(false)
  const [position, setPosition] = useState<Position | null>(null)
  const [metronome] = useState(() => new Metronome(defaultSettings))
  const engine = useRef(metronome)
  const taps = useRef<number[]>([])
  const wakeLock = useRef<WakeLockSentinel | null>(null)

  useEffect(() => engine.current.update(playedSettings), [playedSettings])

  useEffect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)), [settings])

  useEffect(() => () => engine.current.dispose(), [])

  // Visual beat indicator, aligned with when the click is actually heard.
  useEffect(() => {
    if (!running) return
    let frame = 0
    const loop = () => {
      const m = engine.current
      const ctx = m.audioContext
      if (ctx) {
        const heardAt = ctx.currentTime - (ctx.outputLatency || 0) - ctx.baseLatency
        const due = m.drainDue(heardAt)
        const last = due.at(-1)
        if (last) setPosition({ beat: last.beat, sub: last.sub })
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [running])

  const start = useCallback(async () => {
    if (!(await engine.current.start())) return
    setRunning(true)
    try {
      const lock = await navigator.wakeLock?.request('screen')
      // Stopped while the lock was being asked for, or started again and that start has one: no later stop
      // would give this one back, so it goes at once.
      if (engine.current.isRunning && !wakeLock.current) wakeLock.current = lock
      else void lock?.release()
    } catch {
      // wake lock is best effort
    }
  }, [])

  const stop = useCallback(() => {
    engine.current.stop()
    setRunning(false)
    setPosition(null)
    void wakeLock.current?.release()
    wakeLock.current = null
  }, [])

  const toggle = useCallback(() => (engine.current.isRunning ? stop() : void start()), [start, stop])

  const setBpm = useCallback((bpm: number) => setSettings((s) => ({ ...s, bpm: clampBpm(bpm) })), [])
  const nudgeBpm = useCallback((delta: number) => setSettings((s) => ({ ...s, bpm: clampBpm(s.bpm + delta) })), [])

  const setBeats = useCallback((beats: number) => setSettings((s) => withBeats(s, beats)), [])

  /**
   * Points the metronome at a tempo and a bar length without making them the user's: nothing of it is
   * stored, and `release` gives the metronome back as the user left it. It neither starts nor stops.
   */
  const pointAt = useCallback((bpm: number, beats: number) => setPointing((p) => (p?.bpm === bpm && p.beats === beats ? p : { bpm, beats })), [])
  const release = useCallback(() => setPointing(null), [])

  const cycleAccent = useCallback(
    (beat: number) =>
      setSettings((s) => {
        const accents = [...s.accents]
        // accent -> normal -> muted -> accent
        accents[beat] = accents[beat] === 2 ? 1 : accents[beat] === 1 ? 0 : 2
        return { ...s, accents }
      }),
    [],
  )

  const patch = useCallback((p: Partial<MetronomeSettings>) => setSettings((s) => ({ ...s, ...p })), [])

  const tap = useCallback(() => {
    const now = performance.now()
    const recent = [...taps.current.filter((t) => now - t < 2500), now].slice(-6)
    taps.current = recent
    if (recent.length < 2) return
    const avg = (recent[recent.length - 1] - recent[0]) / (recent.length - 1)
    setBpm(60000 / avg)
  }, [setBpm])

  return { settings: playedSettings, running, position, toggle, stop, setBpm, nudgeBpm, setBeats, cycleAccent, patch, tap, pointAt, release }
}
