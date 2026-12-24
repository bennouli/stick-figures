import { HeardClock } from './heardClock'

/**
 * The app's one way to the loudspeaker: the audio context, the master everything goes through, and the
 * ticker that wakes up whoever schedules sound. The metronome and playback share it, so they run by one
 * clock, and neither closes it (rule C1).
 *
 * Sound is scheduled by the "two clocks" pattern: a coarse timer in a worker wakes the page up every 25 ms,
 * and each time everything that falls into the next `AHEAD_S` is handed to the browser with its exact time.
 * Nothing drifts, even if the page stalls.
 */
export interface Sound {
  ctx: AudioContext
  /** Where everything that sounds is connected to. */
  master: AudioNode
}

/** How far ahead sound is handed to the browser: longer than drawing notation keeps the page busy (rule C3). */
export const AHEAD_S = 0.2
/** What is later than this is left out: played late, it would run into what comes next (rule C3). */
export const LATE_S = 0.03

const TICK_MS = 25
const RESUME_WITHIN_MS = 1000
/**
 * How long a start waits for a new context. A slow phone needs a second or two after the tap, and whoever has waited for
 * five believes that nothing will come.
 */
const OPEN_WITHIN_MS = 5000
/** A clock that has not moved for this long stands still, whatever the context says of its state. */
const STANDS_STILL_MS = 1000

/** The browser has not started the sound in time. Its message is the sentence for the user. */
export class SoundNotStarted extends Error {
  constructor() {
    super('The browser did not start the sound. Try again.')
  }
}

let sound: Sound | null = null
/** Whether the context was only just made: it has not run yet, and nobody has waited for it in vain. */
let isNew = false
let clock: HeardClock | null = null
/** Whether the context runs, as far as anyone was told. */
let running = false
/** Whether the context said that it runs while its clock stood still, as Safari's can after an interruption. */
let stuck = false
/** What the last tick saw: the context's clock, the page's, and for how long the first has stood still. */
let watched: { clock: number; page: number; still: number } | null = null
/** The starts that wait for a context that runs. */
const waiting = new Set<(opened: Sound) => void>()

let worker: Worker | null = null
const tickListeners = new Set<() => void>()
const interruptionListeners = new Set<() => void>()

/**
 * Opens the sound, and comes back once it runs. Must be called from a user gesture (iOS/Safari autoplay
 * rules), before anything else is waited for. A context that was interrupted is resumed, and one that does
 * not run within a second is replaced (rule C5). A new one has five seconds, whether it is the first or takes the
 * place of another. When it does not run by then this fails with `SoundNotStarted`, and the next call gives the same
 * one a second more before it is replaced. Sounds that are decoded already fit a new one, too.
 */
export async function openSound(): Promise<Sound> {
  if (sound && stuck) discard(sound)
  const asked = sound ?? make()
  if (asked.ctx.state === 'running') {
    changed(asked)
    return asked
  }
  let start!: (opened: Sound) => void
  const opened = new Promise<Sound>((done) => waiting.add((start = done)))
  resume(asked)
  if (!isNew && !(await within(RESUME_WITHIN_MS, opened)) && sound === asked) {
    discard(asked)
    resume(make())
  }
  if (await within(OPEN_WITHIN_MS, opened)) return opened
  waiting.delete(start)
  isNew = false
  throw new SoundNotStarted()
}

/** Calls `listener` every 25 ms until the returned function is called. For when the sound is open. */
export function onTick(listener: () => void): () => void {
  if (tickListeners.size === 0) {
    clock?.startRun()
    watched = null
    if (!worker) {
      worker = new Worker(new URL('./ticker.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = tick
    }
    worker.postMessage({ type: 'start', interval: TICK_MS })
  }
  tickListeners.add(listener)
  return () => {
    if (tickListeners.delete(listener) && tickListeners.size === 0) worker?.postMessage({ type: 'stop' })
  }
}

/**
 * Calls `listener` when the sound stops by itself, as during a phone call. Whatever sounds has to stop and
 * to say so; it does not start again by itself (rule C5).
 */
export function onInterrupted(listener: () => void): () => void {
  interruptionListeners.add(listener)
  return () => void interruptionListeners.delete(listener)
}

/** The time on the context's clock that is heard now (rule C4). 0 while there is no context. */
export function heardNow(): number {
  return clock?.now() ?? 0
}

function make(): Sound {
  // Treat audio as media playback so the iOS mute switch doesn't silence it (Safari 16.4+).
  const nav = navigator as Navigator & { audioSession?: { type: string } }
  if (nav.audioSession) nav.audioSession.type = 'playback'
  const ctx = new AudioContext({ latencyHint: 'interactive' })
  const made = { ctx, master: masterOf(ctx) }
  ctx.onstatechange = () => changed(made)
  sound = made
  clock = new HeardClock(ctx)
  running = false
  stuck = false
  isNew = true
  return made
}

/** Closes a context that does not work any more. Nobody is told: whatever sounded has stopped already. */
function discard({ ctx }: Sound): void {
  ctx.onstatechange = null
  void ctx.close().catch(() => {})
  sound = null
}

function resume(asked: Sound): void {
  // Safari may never settle this, or refuse it. Whoever waits gives up after a while.
  void asked.ctx.resume().then(
    () => changed(asked),
    () => {},
  )
}

function changed(of: Sound): void {
  if (of !== sound) return
  if (of.ctx.state === 'running') {
    running = true
    isNew = false
    const starts = [...waiting]
    waiting.clear()
    starts.forEach((start) => start(of))
    return
  }
  if (of.ctx.state === 'closed') sound = null
  if (running) interrupted()
}

function interrupted(): void {
  running = false
  for (const listener of [...interruptionListeners]) listener()
}

/** Whether `opened` comes within this many milliseconds. */
async function within(ms: number, opened: Promise<unknown>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const tooLong = new Promise<boolean>((done) => (timer = setTimeout(() => done(false), ms)))
  const inTime = await Promise.race([opened.then(() => true), tooLong])
  clearTimeout(timer)
  return inTime
}

function tick(): void {
  if (tickListeners.size > 0) watch()
  for (const listener of [...tickListeners]) listener()
}

/** Notices a context that says that it runs while its clock stands still. */
function watch(): void {
  if (!sound || !running) return
  const now = { clock: sound.ctx.currentTime, page: performance.now() }
  // After the page was busy, or the computer asleep, one tick says little, and many come at once.
  const passed = watched?.clock === now.clock ? Math.min(now.page - watched.page, 2 * TICK_MS) : null
  watched = { ...now, still: passed === null ? 0 : watched!.still + passed }
  if (watched.still < STANDS_STILL_MS) return
  stuck = true
  interrupted()
}

/** The loudest input that the bend of the master still tells apart; anything louder comes out as `HIGHEST`. */
const LOUDEST = 4
const STRAIGHT_TO = 0.8
/** What the bend goes up to: 1 dB below full level, since a loudspeaker can go higher between two samples than either of them. */
const HIGHEST = 10 ** (-1 / 20)

/** The curve of the master: what comes out for a level that goes in. */
export function softClip(level: number): number {
  const size = Math.abs(level)
  if (size <= STRAIGHT_TO) return level
  const room = HIGHEST - STRAIGHT_TO
  return Math.sign(level) * (STRAIGHT_TO + room * Math.tanh((size - STRAIGHT_TO) / room))
}

/**
 * The master: a soft clipper, so that many drums at once do not crackle (rule C2). Not a compressor: that
 * one delays the sound by 6 ms, makes quiet sounds louder, and differs from browser to browser. A shaper
 * takes levels from -1 to 1 only, so the level is brought down before it and the curve brings it up again.
 */
export function masterOf(ctx: BaseAudioContext): AudioNode {
  const master = ctx.createGain()
  master.gain.value = 1 / LOUDEST
  const clipper = ctx.createWaveShaper()
  // An odd number of points, so that silence stays silent.
  clipper.curve = Float32Array.from({ length: 8193 }, (_, i) => softClip((i / 4096 - 1) * LOUDEST))
  master.connect(clipper).connect(ctx.destination)
  return master
}
