/** What an audio context says of its clock, in seconds. A browser may not know its output latency. */
type Readings = Pick<AudioContext, 'currentTime' | 'baseLatency'> & Partial<Pick<AudioContext, 'outputLatency'>>

/** How long a reading of the clock or of the latency counts. */
const LASTS_S = 1
/** A clock that is off by more than this has jumped, and what was read before says nothing any more. */
const JUMP_S = 0.05

/**
 * Whether reading `outputLatency` can freeze the tab for good in this browser: Firefox before 164 on desktop
 * Linux. It happens at the first read of a context that runs, so reading rarely does not prevent it. What is
 * shown is then early by the latency, which is about 25 ms, and more with Bluetooth. Firefox ESR 153 got the
 * fix in an update, but its user agent does not say which update it is, so it counts as one without.
 */
function latencyCanFreeze(): boolean {
  const { userAgent } = navigator
  const version = /\bFirefox\/(\d+)/.exec(userAgent)?.[1]
  return version !== undefined && Number(version) < 164 && /\bLinux\b/.test(userAgent) && !/\bAndroid\b/.test(userAgent)
}

/**
 * The time on the clock of an audio context that is heard right now, for whatever shows where the sound is
 * (rule C4). It is behind `currentTime`, which is the time that is being handed to the device.
 *
 * - `currentTime` moves in steps of about 10 ms, so the time is computed from the page's own clock, and the
 *   context only says how far apart the two are. A reading is late by up to a step and never early, so the
 *   largest difference of the last second is the right one.
 * - The output latency changes only with the device, so it is read when a run starts and then at most once a
 *   second. Where reading it can freeze the tab, it is never read and counts as 0 (see `latencyCanFreeze`).
 *   `getOutputTimestamp()` freezes the same way, and is wrong in Safari.
 */
export class HeardClock {
  private readonly of: Readings
  /** The page's clock, in milliseconds. */
  private readonly pageNow: () => number
  private readonly readsLatency = !latencyCanFreeze()
  /** How far the context's clock was ahead of the page's, and when. */
  private read: { at: number; ahead: number }[] = []
  private latency = 0
  private latencyReadAt = -Infinity
  private last = -Infinity

  constructor(of: Readings, pageNow = () => performance.now()) {
    this.of = of
    this.pageNow = pageNow
  }

  /** Something begins to sound after silence: nothing read before counts, and the time may be an earlier one. */
  startRun(): void {
    this.read = []
    this.latencyReadAt = -Infinity
    this.last = -Infinity
  }

  /** Never earlier than the last time it said within a run. */
  now(): number {
    const page = this.pageNow() / 1000
    this.last = Math.max(this.last, page + this.ahead(page) - this.of.baseLatency - this.outputLatency(page))
    return this.last
  }

  private ahead(page: number): number {
    const ahead = this.of.currentTime - page
    const lasting = this.read.filter(({ at }) => page - at < LASTS_S)
    const jumped = lasting.length > 0 && Math.abs(ahead - Math.max(...lasting.map((r) => r.ahead))) > JUMP_S
    this.read = [...(jumped ? [] : lasting), { at: page, ahead }]
    return Math.max(...this.read.map((r) => r.ahead))
  }

  private outputLatency(page: number): number {
    if (this.readsLatency && page - this.latencyReadAt >= LASTS_S) {
      this.latency = this.of.outputLatency || 0
      this.latencyReadAt = page
    }
    return this.latency
  }
}
