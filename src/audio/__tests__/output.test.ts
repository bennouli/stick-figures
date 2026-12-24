import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { removeSound, sound, standInSound } from '../../test/sound'
import { heardNow, onInterrupted, onTick, openSound, softClip } from '../output'

beforeEach(standInSound)
afterEach(removeSound)

/** Every stop that a test was given. The app's listeners outlast a test, as its one output does. */
const stops: (() => void)[] = []
afterEach(() => stops.splice(0).forEach((stop) => stop()))

describe('the one output of the app', () => {
  it('is the same for everything that sounds, and is only made once something does (rule C1)', async () => {
    expect([sound.contexts, heardNow()]).toEqual([0, 0])
    const [first, second] = await Promise.all([openSound(), openSound()])
    expect(second).toBe(first)
    expect(await openSound()).toBe(first)
    expect([sound.contexts, sound.closed]).toEqual([1, 0])
  })

  it('ticks while anyone listens (rule C1)', async () => {
    await openSound()
    const metronome = vi.fn()
    const playback = vi.fn()
    const stopMetronome = onTick(metronome)
    const stopPlayback = onTick(playback)
    await sound.pass(0.1)
    expect([metronome, playback].map((f) => f.mock.calls.length)).toEqual([4, 4])
    stopMetronome()
    stopMetronome()
    await sound.pass(0.1)
    expect([metronome, playback].map((f) => f.mock.calls.length)).toEqual([4, 8])
    stopPlayback()
    expect(sound.ticking).toBe(false)
  })

  it('is straight up to 0.8 and bends to 1 above (rule C2)', () => {
    for (const quiet of [0, 0.3, -0.8]) expect(softClip(quiet)).toBe(quiet)
    expect(softClip(1)).toBeGreaterThan(0.9)
    expect(softClip(1)).toBeLessThan(1)
    expect(softClip(3)).toBeCloseTo(1, 3)
    expect(softClip(-3)).toBeCloseTo(-1, 3)
    expect(softClip(4)).toBeLessThanOrEqual(1)
    // No corner where the bend begins.
    expect((softClip(0.801) - softClip(0.8)) / 0.001).toBeCloseTo(1, 1)
  })
})

describe('an interrupted output', () => {
  const told = () => {
    const listener = vi.fn()
    stops.push(onInterrupted(listener))
    return listener
  }

  it('tells whatever sounds, once, and the next start resumes it (rule C5)', async () => {
    const listener = told()
    const before = await openSound()
    expect(listener).not.toHaveBeenCalled()
    await sound.interrupt()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(await openSound()).toBe(before)
    expect([sound.contexts, listener.mock.calls.length]).toEqual([1, 1])
  })

  it('is replaced when it does not run within a second of being asked to (rule C5)', async () => {
    vi.useFakeTimers()
    try {
      const listener = told()
      const before = await openSound()
      await sound.interrupt()
      sound.resuming = 'never'
      const opened = openSound()
      await vi.advanceTimersByTimeAsync(900)
      expect(sound.contexts).toBe(1)
      sound.resuming = 'at once'
      await vi.advanceTimersByTimeAsync(200)
      expect(await opened).not.toBe(before)
      expect([sound.contexts, sound.closed]).toEqual([2, 1])
      // Closing the old one interrupts nothing.
      expect(listener).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('is one that says it runs while its clock stands still, too, and it is replaced (rule C5)', async () => {
    const listener = told()
    await openSound()
    stops.push(onTick(() => {}))
    await sound.pass(2)
    sound.stall()
    await sound.pass(0.5)
    expect(listener).not.toHaveBeenCalled()
    await sound.pass(1)
    expect(listener).toHaveBeenCalledTimes(1)
    await openSound()
    expect([sound.contexts, sound.closed]).toEqual([2, 1])
  })

  it('is none when the page was only busy for a while', async () => {
    const listener = told()
    await openSound()
    stops.push(onTick(() => {}))
    await sound.block(5)
    await sound.pass(0.1)
    expect(listener).not.toHaveBeenCalled()
  })
})
