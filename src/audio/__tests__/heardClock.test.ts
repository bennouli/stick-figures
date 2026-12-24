import { afterEach, describe, expect, it, vi } from 'vitest'
import { HeardClock } from '../heardClock'

/** A context whose clock moves in steps of 10 ms, as a browser's does, read by a page that draws every 7 ms. */
function reading(baseLatency = 0) {
  let latencyReads = 0
  const at = { seconds: 100, latency: 0.03, behind: 0 }
  const clock = new HeardClock(
    {
      get currentTime() {
        return Math.floor((at.seconds - at.behind) * 100 + 1e-6) / 100
      },
      baseLatency,
      get outputLatency() {
        latencyReads++
        return at.latency
      },
    },
    () => at.seconds * 1000 + 5000,
  )
  clock.startRun()
  /** Reads the clock at every frame for this long: how far each reading is from the exact time. */
  const frames = (seconds: number) => {
    const read: { exact: number; heard: number }[] = []
    for (const end = at.seconds + seconds; at.seconds < end; at.seconds += 0.007) read.push({ exact: at.seconds - at.behind, heard: clock.now() })
    return read
  }
  return { at, clock, frames, reads: () => latencyReads }
}

afterEach(() => vi.restoreAllMocks())

const inBrowser = (userAgent: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent)
const firefox = (system: string, version: number) => `Mozilla/5.0 (${system}; rv:${version}.0) Gecko/20100101 Firefox/${version}.0`

describe('the time that is heard', () => {
  it('is behind the clock of the context by both latencies (rule C4)', () => {
    const { frames } = reading(0.01)
    frames(1)
    for (const { exact, heard } of frames(1)) expect(Math.abs(exact - 0.04 - heard)).toBeLessThan(0.001)
  })

  it('reads the output latency at the start of a run and then at most once a second (rule C4)', () => {
    const { clock, frames, reads } = reading()
    clock.now()
    expect(reads()).toBe(1)
    frames(0.9)
    expect(reads()).toBe(1)
    frames(9.1)
    expect(reads()).toBeGreaterThanOrEqual(9)
    expect(reads()).toBeLessThanOrEqual(11)
  })

  it('never runs backwards within a run, whatever the latency and the clock do (rule C4)', () => {
    const { at, frames } = reading()
    const heard = frames(2).map((f) => f.heard)
    // Headphones: a longer way to the ear. Then the context loses time.
    at.latency = 0.2
    heard.push(...frames(2).map((f) => f.heard))
    at.behind = 0.5
    heard.push(...frames(2).map((f) => f.heard))
    expect(heard.every((time, i) => i === 0 || time >= heard[i - 1])).toBe(true)
    // And it is right again.
    const last = frames(0.01)[0]
    expect(Math.abs(last.exact - 0.2 - last.heard)).toBeLessThan(0.002)
  })

  it.each([
    ['162', firefox('X11; Linux x86_64', 162)],
    ['163, the last with the fault', firefox('X11; Ubuntu; Linux x86_64', 163)],
    ['ESR 153, which may have the fix, but does not say so', firefox('X11; Linux x86_64', 153)],
  ])('never reads the output latency in Firefox %s on desktop Linux, and counts it as none (rule C4)', (_, userAgent) => {
    inBrowser(userAgent)
    const { frames, reads } = reading(0.01)
    frames(2)
    for (const { exact, heard } of frames(1)) expect(Math.abs(exact - 0.01 - heard)).toBeLessThan(0.001)
    expect(reads()).toBe(0)
  })

  it.each([
    ['Firefox 164 on Linux', firefox('X11; Linux x86_64', 164)],
    ['Firefox on Android', firefox('Android 16; Mobile', 162)],
    ['Firefox on Windows', firefox('Windows NT 10.0; Win64; x64', 162)],
    ['Firefox on a Mac', firefox('Macintosh; Intel Mac OS X 10.15', 162)],
    ['Chrome on Linux', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.0.0 Safari/537.36'],
  ])('reads it in %s (rule C4)', (_, userAgent) => {
    inBrowser(userAgent)
    const { frames, reads } = reading()
    frames(1)
    for (const { exact, heard } of frames(1)) expect(Math.abs(exact - 0.03 - heard)).toBeLessThan(0.001)
    expect(reads()).toBeGreaterThan(0)
  })

  it('takes a browser that does not know its output latency for one that has none', () => {
    const clock = new HeardClock({ currentTime: 3, baseLatency: 0.01 }, () => 0)
    clock.startRun()
    expect(clock.now()).toBeCloseTo(2.99)
  })
})
