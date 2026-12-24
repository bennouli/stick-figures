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
  /** Runs every context that has been asked to since `resuming` was set to 'when let'. */
  letOpen: () => act(async () => held.splice(0).forEach((open) => open())),
  /** Lets time pass, with a tick every 25 ms, until the screen is drawn again. */
  pass: (seconds: number) =>
    act(async () => {
      for (let left = seconds; left > 1e-9; left -= TICK_S) {
        move(Math.min(left, TICK_S))
        tick()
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
  setValueAtTime() {}
  linearRampToValueAtTime() {}
  exponentialRampToValueAtTime() {}
}

class SilentNode {
  context: SilentContext
  gain = new SilentParam()
  constructor(context: SilentContext) {
    this.context = context
  }
  connect<To>(to: To) {
    return to
  }
  disconnect() {}
}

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
  }
  start(at = 0) {
    this.sounded = { kind: this.kind, at, askedAt: this.context.currentTime, until: Infinity, ...(this.kind === 'click' ? { pitch: this.frequency.value } : { buffer: this.buffer }) }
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
    return new SilentNode(this)
  }
  createOscillator() {
    return new SilentSource(this, 'click')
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
