import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { removeSound, sound, standInSound } from '../../test/sound'
import { defaultSettings } from '../metronome'
import { useMetronome } from '../useMetronome'

// The metronome down to the browser: jsdom has no sound and no wake lock, so these stand in for them.

/** The wake locks that keep the screen on now. */
let locks: number
/** Grants the wake lock that was asked for. */
let grantLock: () => Promise<void>

beforeEach(standInSound)
beforeEach(() => {
  locks = 0
  const asked: (() => void)[] = []
  grantLock = () => act(async () => asked.splice(0).forEach((go) => go()))
  const request = () =>
    new Promise((done) => {
      asked.push(() => {
        locks++
        done({ release: async () => void locks-- })
      })
    })
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
})

afterEach(removeSound)
afterEach(() => void Reflect.deleteProperty(navigator, 'wakeLock'))

const metronome = () => renderHook(() => useMetronome()).result

describe('starting the metronome', () => {
  // The first start waits for the browser to open the sound, and a test says when it has.
  beforeEach(() => void (sound.resuming = 'when let'))

  it('clicks once the browser has opened the sound, and keeps the screen on until it is stopped (rule C6)', async () => {
    const m = metronome()
    act(() => m.current.toggle())
    expect([m.current.running, sound.asked.length]).toEqual([false, 0])
    await sound.letOpen()
    await grantLock()
    expect([m.current.running, sound.asked.length, sound.ticking, locks]).toEqual([true, 1, true, 1])
    act(() => m.current.stop())
    expect([m.current.running, sound.ticking, locks]).toEqual([false, false, 0])
    // The next start does the same again.
    await act(async () => m.current.toggle())
    await grantLock()
    expect([m.current.running, sound.asked.length, sound.ticking, locks]).toEqual([true, 2, true, 1])
  })

  it('stopped while the sound is still being opened, as by leaving practice right after Click, it never clicks', async () => {
    const m = metronome()
    act(() => m.current.toggle())
    act(() => m.current.stop())
    await sound.letOpen()
    await grantLock()
    expect([m.current.running, sound.asked.length, sound.ticking, locks]).toEqual([false, 0, false, 0])
  })

  it('started again after such a stop, it starts once', async () => {
    const m = metronome()
    act(() => m.current.toggle())
    act(() => m.current.stop())
    act(() => m.current.toggle())
    await sound.letOpen()
    await grantLock()
    expect([m.current.running, sound.asked.length, sound.ticking, locks]).toEqual([true, 1, true, 1])
  })

  it('started twice while the sound is still being opened, it starts once', async () => {
    const m = metronome()
    act(() => m.current.toggle())
    act(() => m.current.toggle())
    await sound.letOpen()
    await grantLock()
    expect([m.current.running, sound.asked.length, sound.ticking, locks]).toEqual([true, 1, true, 1])
  })

  it('stopped and started again before the browser has granted the wake lock, it keeps one, and the next stop gives it back', async () => {
    const m = metronome()
    act(() => m.current.toggle())
    await sound.letOpen()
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
    await sound.letOpen()
    act(() => m.current.stop())
    await grantLock()
    expect([m.current.running, locks]).toEqual([false, 0])
  })
})

describe('while the metronome clicks', () => {
  /** Clicks at 120: at 50, 550, 1050 … ms. */
  async function clicking() {
    const m = metronome()
    act(() => m.current.setBpm(120))
    await act(async () => m.current.toggle())
    await grantLock()
    return m
  }

  it('the beat light comes when its click is heard, and not when it is handed over (rule C4)', async () => {
    sound.latency = 0.3
    const m = await clicking()
    await sound.pass(0.325)
    expect([sound.heard.length, m.current.position]).toEqual([1, null])
    await sound.pass(0.05)
    expect(m.current.position).toEqual({ beat: 0, sub: 0 })
    await sound.pass(0.45)
    expect(m.current.position).toEqual({ beat: 0, sub: 0 })
    await sound.pass(0.05)
    expect(m.current.position).toEqual({ beat: 1, sub: 0 })
  })

  it('the output latency is read once a second at most, however often the screen is drawn (rule C4)', async () => {
    await clicking()
    for (let i = 0; i < 30; i++) await sound.pass(0.1)
    expect(sound.latencyReads).toBeGreaterThanOrEqual(3)
    expect(sound.latencyReads).toBeLessThanOrEqual(4)
  })

  it('an interruption stops it, and says so, and the next start clicks again (rule C5)', async () => {
    const m = await clicking()
    await sound.pass(1)
    await sound.interrupt()
    expect([m.current.running, m.current.position, sound.ticking, locks]).toEqual([false, null, false, 0])
    const asked = sound.asked.length
    await sound.pass(1)
    expect(sound.asked.length).toBe(asked)
    await act(async () => m.current.toggle())
    await sound.pass(0.6)
    expect([m.current.running, sound.ticking, sound.asked.length - asked]).toEqual([true, true, 2])
  })

  it('leaves the output of the app open when it goes away (rule C1)', async () => {
    const { result, unmount } = renderHook(() => useMetronome())
    await act(async () => result.current.toggle())
    unmount()
    expect([sound.ticking, sound.closed]).toEqual([false, 0])
  })
})

describe('the time signature', () => {
  it('is only borrowed from a page: it is not stored with the settings of the user (rule P7)', () => {
    const m = metronome()
    act(() => m.current.beatAs({ beats: 6, unit: 8 }))
    expect(m.current.settings).toMatchObject({ beats: 6, unit: 8, accents: [2, 1, 1, 1, 1, 1] })
    act(() => m.current.nudgeBpm(1))
    expect(JSON.parse(localStorage.getItem('stick-figures.metronome')!)).toEqual({ ...defaultSettings, bpm: 91 })
    act(() => m.current.beatAs(undefined))
    expect(m.current.settings).toEqual({ ...defaultSettings, bpm: 91 })
  })

  it('has an accent on one where the accents of the user are for another number of beats, and theirs where they fit (rule T7)', () => {
    localStorage.setItem('stick-figures.metronome', JSON.stringify({ beats: 4, accents: [1, 2, 0, 2] }))
    const m = metronome()
    act(() => m.current.beatAs({ beats: 6, unit: 8 }))
    expect(m.current.settings.accents).toEqual([2, 1, 1, 1, 1, 1])
    act(() => m.current.pointAt(72, { beats: 3, unit: 4 }))
    expect(m.current.settings.accents).toEqual([2, 1, 1])
    act(() => m.current.pointAt(72, { beats: 4, unit: 4 }))
    expect(m.current.settings.accents).toEqual([1, 2, 0, 2])
    act(() => m.current.release())
    act(() => m.current.beatAs(undefined))
    expect(m.current.settings.accents).toEqual([1, 2, 0, 2])
  })

  it('whose beats are taken over leaves the accents of the user for when they fit again (rule T7)', () => {
    localStorage.setItem('stick-figures.metronome', JSON.stringify({ beats: 4, accents: [1, 2, 0, 2] }))
    const m = metronome()
    act(() => m.current.takeBeats(6))
    expect(m.current.settings).toMatchObject({ beats: 6, accents: [2, 1, 1, 1, 1, 1] })
    act(() => m.current.takeBeats(4))
    expect(m.current.settings).toMatchObject({ beats: 4, accents: [1, 2, 0, 2] })
    // What the user changes goes by what is shown.
    act(() => m.current.takeBeats(3))
    act(() => m.current.cycleAccent(1))
    expect(m.current.settings.accents).toEqual([2, 0, 1])
    act(() => m.current.setBeats(4))
    expect(m.current.settings.accents).toEqual([2, 0, 1, 1])
  })

  it('is the one the metronome is pointed at while it is (rule P7)', () => {
    const m = metronome()
    act(() => m.current.pointAt(72, { beats: 6, unit: 8 }))
    expect(m.current.settings).toMatchObject({ bpm: 72, beats: 6, unit: 8 })
    act(() => m.current.release())
    expect(m.current.settings).not.toHaveProperty('unit')
  })
})
