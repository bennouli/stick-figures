import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { TimeSignature } from '../exercise/model'
import {
  type AccentLevel,
  clampBpm,
  defaultSettings,
  Metronome,
  type MetronomeSettings,
  type PlayedSettings,
  type StartOptions,
} from './metronome'
import { heardNow, onInterrupted } from './output'
import { useKeepAwake } from './wakeLock'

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

/** A tempo and a time signature that the metronome is pointed at for a while, in place of the user's own. */
interface Pointing extends TimeSignature {
  bpm: number
}

/** Who makes the clicks in the metronome's place says which of them have been heard, as the metronome does. */
type Clicking = Pick<Metronome, 'drainDue'>

/** What playback has while it makes the metronome's clicks (rules P3 and P4). */
export interface ClickLoan {
  /**
   * The bar line up to which the metronome still clicks itself, and from which on playback does. It moves when
   * the tempo changes. undefined: the metronome does not click itself, or not any more.
   */
  joinAt: () => number | undefined
  /** The metronome clicks itself again, from this click on, when its switch is on. Without `next` it stays silent. */
  giveBack: (next?: StartOptions) => void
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
  /** The time signature of the notation on the screen, if there is any. It is never one of the user's settings. */
  const [written, setWritten] = useState<TimeSignature>()
  /** What the metronome clicks at and shows. While it is pointed, the user's settings are left as they are. */
  const playedSettings = useMemo((): PlayedSettings => {
    if (pointing) return { ...withBeats({ ...settings, bpm: clampBpm(pointing.bpm) }, pointing.beats), unit: pointing.unit }
    return written ? { ...withBeats(settings, written.beats), unit: written.unit } : settings
  }, [settings, pointing, written])
  /** Whether the click is switched on. It clicks then, whether the metronome makes the clicks or playback does. */
  const [running, setRunning] = useState(false)
  const isOn = useRef(false)
  const turnSwitch = useCallback((on: boolean) => {
    isOn.current = on
    setRunning(on)
  }, [])
  /** Playback, while it makes the clicks. */
  const [lentTo, setLentTo] = useState<Clicking | null>(null)
  const lent = useRef<Clicking | null>(null)
  const [position, setPosition] = useState<Position | null>(null)
  const [metronome] = useState(() => new Metronome(defaultSettings))
  const engine = useRef(metronome)
  const taps = useRef<number[]>([])

  useEffect(() => engine.current.update(playedSettings), [playedSettings])

  useEffect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)), [settings])

  useKeepAwake(running)

  // Visual beat indicator, aligned with when the click is actually heard. Playback keeps it going without the click, too.
  useEffect(() => {
    if (!running && !lentTo) return
    let frame = 0
    const loop = () => {
      const now = heardNow()
      const last = [...engine.current.drainDue(now), ...(lentTo?.drainDue(now) ?? [])].at(-1)
      if (last) setPosition({ beat: last.beat, sub: last.sub })
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [running, lentTo])

  const start = useCallback(async () => {
    // It still clicks up to the bar line at which playback joins.
    if (lent.current && engine.current.isRunning) {
      engine.current.mute(false)
      return turnSwitch(true)
    }
    if (!lent.current && !(await engine.current.start())) return
    // Playback makes the clicks, maybe only since the sound was being opened.
    if (lent.current) engine.current.stop()
    turnSwitch(true)
  }, [turnSwitch])

  const end = useCallback(() => {
    engine.current.stop()
    turnSwitch(false)
    setPosition(null)
  }, [turnSwitch])

  /** Switches the click off. While playback waits for its bar line, it goes on in silence: that line stays where it is, and the click can be switched on again before it comes. */
  const stop = useCallback(() => {
    if (!lent.current || !engine.current.isRunning) return end()
    engine.current.mute()
    turnSwitch(false)
  }, [end, turnSwitch])

  // The metronome goes silent with whatever shows it, and when the browser takes the sound away (rule C5).
  useEffect(() => end, [end])
  useEffect(() => onInterrupted(end), [end])

  const toggle = useCallback(() => (isOn.current ? stop() : void start()), [start, stop])

  /**
   * Playback makes the clicks from now on. If the metronome clicks, it goes on up to its next bar line, where
   * playback joins it; without `joins` it is silent at once. Meanwhile the switch only says whether playback clicks.
   */
  const lendClick = useCallback((to: Clicking, joins: boolean): ClickLoan => {
    lent.current = to
    setLentTo(to)
    if (joins) engine.current.endAtBar()
    else engine.current.stop()
    return {
      joinAt: () => engine.current.nextBarTime(),
      giveBack: (next) => {
        if (lent.current !== to) return
        lent.current = null
        setLentTo(null)
        // It may still keep the time in silence.
        if (!isOn.current) end()
        else if (engine.current.isRunning) engine.current.endAtBar(false)
        else if (next) void engine.current.start(next)
      },
    }
  }, [end])

  const setBpm = useCallback((bpm: number) => setSettings((s) => ({ ...s, bpm: clampBpm(bpm) })), [])
  const nudgeBpm = useCallback((delta: number) => setSettings((s) => ({ ...s, bpm: clampBpm(s.bpm + delta) })), [])

  const setBeats = useCallback((beats: number) => setSettings((s) => withBeats(s, beats)), [])

  /**
   * Points the metronome at a tempo and a time signature without making them the user's: nothing of it is
   * stored, and `release` gives the metronome back as the user left it. It neither starts nor stops.
   */
  const pointAt = useCallback((bpm: number, { beats, unit }: TimeSignature) => setPointing((p) => (p?.bpm === bpm && p.beats === beats && p.unit === unit ? p : { bpm, beats, unit })), [])
  const release = useCallback(() => setPointing(null), [])

  /**
   * Has the metronome beat as the notation on the screen is written, at the user's tempo, for as long as it is
   * there (rule P7). undefined: there is none any more.
   */
  const beatAs = useCallback((signature: TimeSignature | undefined) => setWritten(signature), [])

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

  return { settings: playedSettings, running, position, toggle, stop, setBpm, nudgeBpm, setBeats, beatAs, cycleAccent, patch, tap, pointAt, release, lendClick }
}
