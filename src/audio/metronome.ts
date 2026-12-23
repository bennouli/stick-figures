/**
 * Metronome engine based on the "two clocks" pattern:
 * a coarse JS timer (in a worker) wakes up every LOOKAHEAD_MS and schedules
 * every click that falls into the next SCHEDULE_AHEAD_S on the precise
 * AudioContext clock. Clicks never drift, even if the UI thread stalls.
 */

export type AccentLevel = 0 | 1 | 2 // 0 = muted, 1 = normal, 2 = accent

export interface MetronomeSettings {
  bpm: number
  /** Beats per bar (numerator). */
  beats: number
  /** Clicks per beat: 1 = quarters, 2 = eighths, 3 = triplets, 4 = sixteenths. */
  subdivision: number
  /** One entry per beat. */
  accents: AccentLevel[]
  /** 0..1 */
  volume: number
  /** Volume of subdivision clicks relative to the main beat, 0..1 */
  subdivisionVolume: number
}

export interface ClickEvent {
  /** AudioContext time the click is heard at the output (before device latency). */
  time: number
  beat: number
  sub: number
  bar: number
  level: AccentLevel | 'sub'
}

export const MIN_BPM = 20
export const MAX_BPM = 300

const LOOKAHEAD_MS = 25
const SCHEDULE_AHEAD_S = 0.12

export const defaultSettings: MetronomeSettings = {
  bpm: 90,
  beats: 4,
  subdivision: 1,
  accents: [2, 1, 1, 1],
  volume: 0.8,
  subdivisionVolume: 0.5,
}

export function clampBpm(bpm: number): number {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)))
}

export class Metronome {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private worker: Worker | null = null
  private settings: MetronomeSettings
  private nextTime = 0
  private beat = 0
  private sub = 0
  private bar = 0
  private running = false
  /** Goes up with every start and stop, so a start that had to wait knows whether another one came after it. */
  private turn = 0
  /** Recently scheduled clicks, used by the UI and later by timing analysis. */
  private queue: ClickEvent[] = []

  constructor(settings: MetronomeSettings) {
    this.settings = settings
  }

  get isRunning(): boolean {
    return this.running
  }

  get audioContext(): AudioContext | null {
    return this.ctx
  }

  update(settings: MetronomeSettings): void {
    this.settings = settings
    if (this.master) this.master.gain.value = settings.volume
    if (this.beat >= settings.beats) this.beat = 0
    if (this.sub >= settings.subdivision) this.sub = 0
  }

  /**
   * Must be called from a user gesture (iOS/Safari autoplay rules). The browser may take a moment to open
   * the sound. A stop in that time cancels the start, and another start takes its place. Says whether the
   * metronome clicks because of this call.
   */
  async start(): Promise<boolean> {
    if (this.running) return false
    const turn = ++this.turn
    if (!this.ctx) {
      // Treat audio as media playback so the iOS mute switch doesn't silence it (Safari 16.4+).
      const nav = navigator as Navigator & { audioSession?: { type: string } }
      if (nav.audioSession) nav.audioSession.type = 'playback'
      this.ctx = new AudioContext({ latencyHint: 'interactive' })
      this.master = this.ctx.createGain()
      this.master.gain.value = this.settings.volume
      this.master.connect(this.ctx.destination)
    }
    if (this.ctx.state !== 'running') await this.ctx.resume()
    if (turn !== this.turn) return false

    if (!this.worker) {
      this.worker = new Worker(new URL('./ticker.worker.ts', import.meta.url), { type: 'module' })
      this.worker.onmessage = () => this.schedule()
    }

    this.beat = 0
    this.sub = 0
    this.bar = 0
    this.queue = []
    this.nextTime = this.ctx.currentTime + 0.05
    this.running = true
    this.schedule()
    this.worker.postMessage({ type: 'start', interval: LOOKAHEAD_MS })
    return true
  }

  stop(): void {
    this.turn++
    this.running = false
    this.worker?.postMessage({ type: 'stop' })
    this.queue = []
  }

  /** Returns and removes all clicks whose time has passed. */
  drainDue(now: number): ClickEvent[] {
    const due: ClickEvent[] = []
    while (this.queue.length && this.queue[0].time <= now) due.push(this.queue.shift()!)
    return due
  }

  dispose(): void {
    this.stop()
    this.worker?.terminate()
    this.worker = null
    void this.ctx?.close()
    this.ctx = null
  }

  private schedule(): void {
    if (!this.running || !this.ctx) return
    const horizon = this.ctx.currentTime + SCHEDULE_AHEAD_S
    while (this.nextTime < horizon) {
      this.scheduleClick()
      this.advance()
    }
  }

  private scheduleClick(): void {
    const { accents, subdivision, subdivisionVolume } = this.settings
    const level: ClickEvent['level'] = this.sub === 0 ? (accents[this.beat] ?? 1) : 'sub'
    this.queue.push({ time: this.nextTime, beat: this.beat, sub: this.sub, bar: this.bar, level })
    if (level === 0) return
    if (level === 'sub' && (subdivision === 1 || subdivisionVolume === 0)) return

    const ctx = this.ctx!
    const freq = level === 2 ? 1800 : level === 1 ? 1200 : 900
    const peak = level === 'sub' ? subdivisionVolume * 0.6 : level === 2 ? 1 : 0.7
    const t = this.nextTime

    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.value = freq
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(peak, t + 0.001)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.05)
    osc.connect(env).connect(this.master!)
    osc.start(t)
    osc.stop(t + 0.06)
  }

  private advance(): void {
    const { bpm, beats, subdivision } = this.settings
    this.nextTime += 60 / bpm / subdivision
    this.sub++
    if (this.sub >= subdivision) {
      this.sub = 0
      this.beat++
      if (this.beat >= beats) {
        this.beat = 0
        this.bar++
      }
    }
  }
}
