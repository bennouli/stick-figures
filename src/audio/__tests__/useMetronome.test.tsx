import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMetronome } from '../useMetronome'

// The metronome down to the browser: jsdom has no sound, no worker and no wake lock, so these stand in
// for them. The first start waits for the browser to open the sound, and a test says when it has.

/** Opens the sound for every start that waits for it. */
let openSound: () => Promise<void>
/** How many clicks were handed to the browser to play. */
let clicks: number
/** What the ticker, which wakes the engine up, was last told. */
let ticker: string | undefined
/** The wake locks that keep the screen on now. */
let locks: number
/** Grants the wake lock that was asked for. */
let grantLock: () => Promise<void>

beforeEach(() => {
  localStorage.clear()
  clicks = 0
  ticker = undefined
  locks = 0
  const waiting: (() => void)[] = []
  const asked: (() => void)[] = []
  const all = (list: (() => void)[]) => act(async () => list.splice(0).forEach((go) => go()))
  openSound = () => all(waiting)
  grantLock = () => all(asked)

  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} })
  const node = () => ({ gain: param(), frequency: param(), connect: (to: unknown) => to, start: () => void clicks++, stop() {} })
  class Sound {
    state = 'suspended'
    currentTime = 0
    baseLatency = 0
    destination = {}
    createGain = node
    createOscillator = node
    resume() {
      return new Promise<void>((done) => {
        waiting.push(() => {
          this.state = 'running'
          done()
        })
      })
    }
    async close() {}
  }
  class Ticker {
    postMessage({ type }: { type: string }) {
      ticker = type
    }
    terminate() {}
  }
  vi.stubGlobal('AudioContext', Sound)
  vi.stubGlobal('Worker', Ticker)
  const request = () =>
    new Promise((done) => {
      asked.push(() => {
        locks++
        done({ release: async () => void locks-- })
      })
    })
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
})

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'wakeLock')
})

const metronome = () => renderHook(() => useMetronome()).result

describe('starting the metronome', () => {
  it('clicks once the browser has opened the sound, and keeps the screen on until it is stopped', async () => {
    const m = metronome()
    act(() => m.current.toggle())
    expect([m.current.running, clicks]).toEqual([false, 0])
    await openSound()
    await grantLock()
    expect([m.current.running, clicks, ticker, locks]).toEqual([true, 1, 'start', 1])
    act(() => m.current.stop())
    expect([m.current.running, ticker, locks]).toEqual([false, 'stop', 0])
    // The next start does the same again.
    await act(async () => m.current.toggle())
    await grantLock()
    expect([m.current.running, clicks, ticker, locks]).toEqual([true, 2, 'start', 1])
  })

  it('stopped while the sound is still being opened, as by leaving practice right after Click, it never clicks', async () => {
    const m = metronome()
    act(() => m.current.toggle())
    act(() => m.current.stop())
    await openSound()
    await grantLock()
    expect([m.current.running, clicks, ticker, locks]).toEqual([false, 0, undefined, 0])
  })

  it('started again after such a stop, it starts once', async () => {
    const m = metronome()
    act(() => m.current.toggle())
    act(() => m.current.stop())
    act(() => m.current.toggle())
    await openSound()
    await grantLock()
    expect([m.current.running, clicks, ticker, locks]).toEqual([true, 1, 'start', 1])
  })

  it('started twice while the sound is still being opened, it starts once', async () => {
    const m = metronome()
    act(() => m.current.toggle())
    act(() => m.current.toggle())
    await openSound()
    await grantLock()
    expect([m.current.running, clicks, ticker, locks]).toEqual([true, 1, 'start', 1])
  })

  it('stopped and started again before the browser has granted the wake lock, it keeps one, and the next stop gives it back', async () => {
    const m = metronome()
    act(() => m.current.toggle())
    await openSound()
    act(() => m.current.stop())
    await act(async () => m.current.toggle())
    await grantLock()
    expect([m.current.running, locks]).toEqual([true, 1])
    act(() => m.current.stop())
    expect(locks).toBe(0)
  })

  it('stopped before the browser has granted the wake lock, it does not keep the screen on', async () => {
    const m = metronome()
    act(() => m.current.toggle())
    await openSound()
    act(() => m.current.stop())
    await grantLock()
    expect([m.current.running, locks]).toEqual([false, 0])
  })
})
