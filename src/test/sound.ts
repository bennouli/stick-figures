import { act } from '@testing-library/react'
import { vi } from 'vitest'

/**
 * Stands in for the browser's sound, which jsdom has none of: the audio context, the worker that ticks and
 * the clock both run by. Nothing is heard. What the app hands to the browser is recorded with its time, and
 * time passes only when a test says so. The app's own code runs down to there. A test file uses it with
 * `beforeEach(standInSound)` and `afterEach(removeSound)`.
 */

/** One sound that was handed to the browser. Times are in seconds, on the clock of its context. */
export interface Sounded {
  /** A click of the metronome is made on the spot; a stroke plays a sample. */
  kind: 'click' | 'stroke'
  /** When it begins. */
  at: number
  /** When it was handed over. */
  askedAt: number
  /** When it is cut off. */
  until: number
  /** The pitch of a click, in hertz. */
  pitch?: number
  /** The sample of a stroke. */
  buffer?: AudioBuffer | null
  /** Its name: what `soundsOf` in `src/test/sounds.ts` calls it. */
  sample?: string
  /** How loud it is when it is handed over, at its loudest, with every gain on its way out but the master. */
  level: number
}

/** A decoded sample. Its name is what its file or its first value says: see `soundsOf`. */
class SilentBuffer {
  numberOfChannels: number
  length: number
  sampleRate: number
  sample = ''
  /** Made when it is asked for: a test may have samples of many megabytes that nobody looks into. */
  private data: Float32Array[] | undefined
  constructor(numberOfChannels: number, length: number, sampleRate: number) {
    this.numberOfChannels = numberOfChannels
    this.length = length
    this.sampleRate = sampleRate
  }
  get duration() {
    return this.length / this.sampleRate
  }
  getChannelData(channel: number) {
    this.data ??= Array.from({ length: this.numberOfChannels }, () => new Float32Array(this.length))
    return this.data[channel]
  }
}

const TICK_S = 0.025

let asked: Sounded[] = []
let contexts: SilentContext[] = []
/** Starts again at every test; the page's own clock runs with it. */
let time = 0
let latency = 0
let latencyReads = 0
let ticking = false
let resuming: 'at once' | 'when let' | 'never' = 'at once'
let held: (() => void)[] = []
let decoding: 'at once' | 'when let' | 'never' = 'at once'
let decoded = 0
let heldDecoding: (() => void)[] = []
/** The app keeps its worker from one test to the next, so all of them hear the one ticker. */
const workers = new Set<SilentWorker>()

export const sound = {
  /** Everything the app asked for, also what was cut off before it began. */
  get asked() {
    return asked
  },
  /** What is heard: everything asked for but not cut off before it began. */
  get heard() {
    return asked.filter(({ at, until }) => until > at)
  },
  /** The clock of the context in use. */
  get now() {
    return contexts.at(-1)?.currentTime ?? 0
  },
  /** How many contexts the app has made. */
  get contexts() {
    return contexts.length
  },
  /** How many of them it has closed. */
  get closed() {
    return contexts.filter(({ state }) => state === 'closed').length
  },
  /** Whether the app is woken up every 25 ms. */
  get ticking() {
    return ticking
  },
  /** How often the app has read the output latency. */
  get latencyReads() {
    return latencyReads
  },
  /** The seconds a sound takes from the context to the ear. */
  set latency(seconds: number) {
    latency = seconds
  },
  /** What becomes of a context that is asked to run: it runs at once, or when `letOpen` is called, or never. */
  set resuming(how: typeof resuming) {
    resuming = how
  },
  /** What becomes of a sample that is to be decoded: it is at once, or when `letDecode` is called, or it cannot be. */
  set decoding(how: typeof decoding) {
    decoding = how
  },
  letDecode: () => act(async () => heldDecoding.splice(0).forEach((go) => go())),
  /** How many samples have been decoded. */
  get decoded() {
    return decoded
  },
  /** Runs every context that has been asked to since `resuming` was set to 'when let'. */
  letOpen: () => act(async () => held.splice(0).forEach((open) => open())),
  /** Lets time pass, with a tick every 25 ms, until the screen is drawn again. */
  pass: (seconds: number) =>
    act(async () => {
      for (let left = seconds; left > 1e-9; left -= TICK_S) {
        move(Math.min(left, TICK_S))
        tick()
        // In a browser, what a tick has started goes on before the next one comes.
        for (let i = 0; i < 10; i++) await null
      }
      await drawn()
    }),
  /** Lets time pass while the page is too busy to hear a tick. The next one comes when it is over. */
  block: (seconds: number) =>
    act(async () => {
      move(seconds)
      tick()
      await drawn()
    }),
  /** Something else takes the sound away, as a call does on an iPad. */
  interrupt: () => act(async () => contexts.at(-1)?.become('interrupted' as AudioContextState)),
  /** The context goes on saying that it runs, and its clock stands still. */
  stall() {
    contexts.at(-1)!.stalled = true
  },
}

function move(seconds: number) {
  time += seconds
  for (const context of contexts) if (context.state === 'running' && !context.stalled) context.currentTime += seconds
}

function tick() {
  if (ticking) for (const worker of workers) worker.onmessage?.()
}

/** After the next frame: the one that is due may have been asked for before time passed. */
const drawn = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))

class SilentParam {
  value = 0
  /** The highest of what it was told to be later. */
  private planned = 0
  get highest() {
    return Math.max(this.value, this.planned)
  }
  setValueAtTime(value: number) {
    this.planned = Math.max(this.planned, value)
  }
  linearRampToValueAtTime(value: number) {
    this.setValueAtTime(value)
  }
  exponentialRampToValueAtTime(value: number) {
    this.setValueAtTime(value)
  }
  cancelScheduledValues() {}
}

class SilentNode {
  context: SilentContext
  gain = new SilentParam()
  private to?: SilentNode
  constructor(context: SilentContext) {
    this.context = context
  }
  connect<To>(to: To) {
    if (to instanceof SilentNode) this.to = to
    return to
  }
  /** How loud something is that goes through here, up to the master, which is the same for all. */
  get level(): number {
    return this.to && !(this.to instanceof SilentShaper) ? this.gain.highest * this.to.level : 1
  }
  disconnect() {}
}

/** The master is the gain before it. */
class SilentShaper extends SilentNode {}

class SilentSource extends SilentNode {
  kind: Sounded['kind']
  frequency = new SilentParam()
  playbackRate = new SilentParam()
  buffer: AudioBuffer | null = null
  onended: (() => void) | null = null
  private sounded?: Sounded
  constructor(context: SilentContext, kind: Sounded['kind']) {
    super(context)
    this.kind = kind
    this.gain.value = 1
    this.playbackRate.value = 1
  }
  start(at = 0) {
    this.sounded = { kind: this.kind, at, askedAt: this.context.currentTime, until: Infinity, level: this.level, ...(this.kind === 'click' ? { pitch: this.frequency.value } : { buffer: this.buffer, sample: (this.buffer as unknown as SilentBuffer).sample }) }
    asked.push(this.sounded)
  }
  stop(at = 0) {
    this.sounded!.until = Math.max(at, this.context.currentTime)
  }
}

class SilentContext {
  state: AudioContextState = 'suspended'
  currentTime = 0
  stalled = false
  sampleRate = 48000
  baseLatency = 0
  destination = {}
  onstatechange: (() => void) | null = null
  constructor() {
    contexts.push(this)
  }
  get outputLatency() {
    latencyReads++
    return latency
  }
  become(state: AudioContextState) {
    this.state = state
    this.onstatechange?.()
  }
  resume() {
    if (resuming === 'never') return new Promise<void>(() => {})
    if (resuming === 'at once') {
      this.become('running')
      return Promise.resolve()
    }
    return new Promise<void>((done) => {
      held.push(() => {
        this.become('running')
        done()
      })
    })
  }
  async close() {
    this.become('closed')
  }
  createGain() {
    return new SilentNode(this)
  }
  createWaveShaper() {
    return new SilentShaper(this)
  }
  createOscillator() {
    return new SilentSource(this, 'click')
  }
  createBuffer(channels: number, length: number, rate: number) {
    return new SilentBuffer(channels, length, rate)
  }
  /** What is in the file is the name of the sample and how many seconds it lasts: see `soundsOf`. */
  async decodeAudioData(bytes: ArrayBuffer) {
    if (decoding === 'never') throw new DOMException('Unable to decode audio data', 'EncodingError')
    if (decoding === 'when let') await new Promise<void>((done) => heldDecoding.push(done))
    const { sample, seconds, channels } = JSON.parse(new TextDecoder().decode(bytes)) as { sample: string; seconds: number; channels: number }
    decoded++
    return Object.assign(new SilentBuffer(channels, seconds * this.sampleRate, this.sampleRate), { sample })
  }
  createBufferSource() {
    return new SilentSource(this, 'stroke')
  }
}

class SilentWorker {
  onmessage: (() => void) | null = null
  constructor() {
    workers.add(this)
  }
  postMessage({ type }: { type: 'start' | 'stop' }) {
    ticking = type === 'start'
  }
  terminate() {
    workers.delete(this)
  }
}

/** Before a test: nothing has sounded, and a context runs as soon as it is asked to. */
export function standInSound() {
  asked = []
  contexts = []
  held = []
  time = 0
  latency = 0
  latencyReads = 0
  resuming = 'at once'
  decoding = 'at once'
  decoded = 0
  heldDecoding = []
  vi.stubGlobal('AudioContext', SilentContext)
  vi.stubGlobal('Worker', SilentWorker)
  vi.spyOn(performance, 'now').mockImplementation(() => time * 1000)
}

/** After a test. The browser closes the context, so the app makes a new one in the next test. */
export function removeSound() {
  act(() => contexts.forEach((context) => context.become('closed')))
  vi.mocked(performance.now).mockRestore()
  vi.unstubAllGlobals()
}
