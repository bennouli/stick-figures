import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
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
import { heardNow, onInterrupted, SoundNotStarted } from './output'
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
  /**
   * Playback has handed out all of its clicks, and the metronome makes the ones that follow, from this one on. While its
   * switch is off it only keeps the time, so that it is in time when it is switched on before playback is over.
   */
  goOnFrom: (next: StartOptions) => void
  /** Playback is over. The metronome clicks itself again, from `next` on unless it does already, when its switch is on. Without `next` it stays silent. */
  giveBack: (next?: StartOptions) => void
}

const between1And16 = (beats: number) => Math.min(16, Math.max(1, beats))
const normalBar = (beats: number) => Array.from({ length: beats }, (_, i): AccentLevel => (i === 0 ? 2 : 1))

/**
 * The settings with accents that fit their beats. Those for another number of beats say nothing of the bar: they give way
 * to one on the first beat (rule T7).
 */
const fitting = (s: MetronomeSettings): MetronomeSettings => (s.accents.length === s.beats ? s : { ...s, accents: normalBar(s.beats) })

/** The settings with as many beats as the user asks for. The accents so far stay, and a new beat is a normal one. */
function withBeats(s: MetronomeSettings, beats: number): MetronomeSettings {
  const n = between1And16(beats)
  const { accents } = fitting(s)
  return { ...s, beats: n, accents: normalBar(n).map((level, i) => accents[i] ?? level) }
}

/** The settings for a bar as it is written. */
const asWritten = (s: MetronomeSettings, { beats, unit }: TimeSignature): PlayedSettings => ({ ...fitting({ ...s, beats: between1And16(beats) }), unit })

export function useMetronome() {
  // The user's own settings: what is stored, and what the metronome goes back to once it is released. Their accents can
  // be for another number of beats (see `takeBeats`).
  const [settings, setSettings] = useState<MetronomeSettings>(loadSettings)
  const [pointing, setPointing] = useState<Pointing | null>(null)
  /** The time signature of the notation on the screen, if there is any. It is never one of the user's settings. */
  const [written, setWritten] = useState<TimeSignature>()
  /** What the metronome clicks at and shows. While it is pointed, the user's settings are left as they are. */
  const playedSettings = useMemo((): PlayedSettings => {
    if (pointing) return asWritten({ ...settings, bpm: clampBpm(pointing.bpm) }, pointing)
    return written ? asWritten(settings, written) : fitting(settings)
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
      const due = [...engine.current.drainDue(now), ...(lentTo?.drainDue(now) ?? [])]
      const last = due.sort((a, b) => a.time - b.time).at(-1)
      if (last) setPosition({ beat: last.beat, sub: last.sub })
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [running, lentTo])

  /** Starts the engine, and says so when the browser does not start the sound. */
  const startEngine = useCallback(async (options?: StartOptions) => {
    try {
      return await engine.current.start(options)
    } catch (reason) {
      if (!(reason instanceof SoundNotStarted)) throw reason
      toast.error(reason.message, { id: reason.message })
      return false
    }
  }, [])

  const start = useCallback(async () => {
    // It still clicks up to the bar line at which playback joins, or already from the one at which playback ends.
    if (lent.current && engine.current.isRunning) {
      engine.current.mute(false)
      return turnSwitch(true)
    }
    if (!lent.current && !(await startEngine())) return
    // Playback makes the clicks, maybe only since the sound was being opened.
    if (lent.current) engine.current.stop()
    turnSwitch(true)
  }, [startEngine, turnSwitch])

  const end = useCallback(() => {
    engine.current.stop()
    turnSwitch(false)
    setPosition(null)
  }, [turnSwitch])

  /**
   * Switches the click off. While playback waits for the bar line at which it joins, or is about to end, the metronome
   * goes on in silence: that line stays where it is, and the click is in time when it is switched on again.
   */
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
      goOnFrom: (next) => {
        if (lent.current === to) void startEngine({ ...next, muted: !isOn.current })
      },
      giveBack: (next) => {
        if (lent.current !== to) return
        lent.current = null
        setLentTo(null)
        // It may still keep the time in silence.
        if (!isOn.current) end()
        else if (engine.current.isRunning) engine.current.endAtBar(false)
        else if (next) void startEngine(next)
      },
    }
  }, [end, startEngine])

  const setBpm = useCallback((bpm: number) => setSettings((s) => ({ ...s, bpm: clampBpm(bpm) })), [])
  const nudgeBpm = useCallback((delta: number) => setSettings((s) => ({ ...s, bpm: clampBpm(s.bpm + delta) })), [])

  const setBeats = useCallback((beats: number) => setSettings((s) => withBeats(s, beats)), [])
  /**
   * Takes over the beats of an exercise, also for the Metronome tab. The user's accents are kept as they are, for when they
   * fit again: whoever looks at an exercise in 6/8 has theirs back with the next one in 4/4.
   */
  const takeBeats = useCallback((beats: number) => setSettings((s) => ({ ...s, beats: between1And16(beats) })), [])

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
        const accents = [...fitting(s).accents]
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

  return { settings: playedSettings, running, position, toggle, stop, setBpm, nudgeBpm, setBeats, takeBeats, beatAs, cycleAccent, patch, tap, pointAt, release, lendClick }
}
