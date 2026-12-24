import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { removeSound, sound, standInSound } from '../../test/sound'
import { defaultSettings, Metronome, type PlayedSettings } from '../metronome'

beforeEach(standInSound)
afterEach(removeSound)

/** Every metronome of a test, so that none ticks on into the next one. */
const made: Metronome[] = []
afterEach(() => made.splice(0).forEach((metronome) => metronome.stop()))

/** 120 beats a minute: one every half second, four to the bar. */
function metronome(settings: Partial<PlayedSettings> = {}) {
  const m = new Metronome({ ...defaultSettings, bpm: 120, ...settings })
  made.push(m)
  return m
}

/** When clicks are heard, in milliseconds. */
const times = () => sound.heard.map(({ at }) => Math.round(at * 1000))
const ACCENT = 1800
/** When the accented ones are, which is one on every bar line. */
const barLines = () => sound.heard.filter(({ pitch }) => pitch === ACCENT).map(({ at }) => Math.round(at * 1000))

describe('handing clicks to the browser', () => {
  it('happens 200 ms ahead, and no earlier (rule C3)', async () => {
    await metronome({ subdivision: 4 }).start()
    await sound.pass(5)
    const ahead = sound.asked.slice(2).map(({ at, askedAt }) => at - askedAt)
    expect(Math.max(...ahead)).toBeLessThanOrEqual(0.2)
    expect(Math.min(...ahead)).toBeGreaterThan(0.17)
  })

  it('goes on in time when the page was busy for less than that (rule C3)', async () => {
    await metronome().start()
    for (let i = 0; i < 10; i++) await sound.block(0.17)
    expect(times()).toEqual([50, 550, 1050, 1550])
    expect(sound.asked.every(({ at, askedAt }) => at >= askedAt)).toBe(true)
  })

  it('leaves out a click that is more than 30 ms late, and the next ones are in time (rule C3)', async () => {
    await metronome().start()
    // The clicks at 550 and 1050 ms have passed by 1090; the one at 1550 has not.
    await sound.block(1.09)
    await sound.pass(0.5)
    expect(times()).toEqual([50, 1550])
  })

  it('plays one that is less late (rule C3)', async () => {
    await metronome().start()
    await sound.block(0.57)
    expect(times()).toEqual([50, 550])
  })

  it('cuts off what was handed over already when it is stopped', async () => {
    const m = metronome({ bpm: 300, subdivision: 4 })
    await m.start()
    await sound.pass(1)
    const stopped = sound.now
    m.stop()
    await sound.pass(1)
    expect(sound.asked.some(({ at }) => at > stopped + 0.1)).toBe(true)
    expect(Math.max(...sound.heard.map(({ at }) => at))).toBeLessThanOrEqual(stopped + 0.01)
    expect(Math.max(...sound.asked.slice(-3).map(({ until }) => until))).toBeLessThanOrEqual(stopped + 0.011)
  })
})

describe('the beat unit', () => {
  it('makes the click of a 6/8 bar run at the printed tempo: the tempo counts quarters (rule P7)', async () => {
    // At 60 a quarter lasts a second, so a bar of 6/8 lasts three.
    await metronome({ bpm: 60, beats: 6, accents: [2, 1, 1, 1, 1, 1], unit: 8 }).start()
    await sound.pass(6.5)
    expect(times().slice(0, 4)).toEqual([50, 550, 1050, 1550])
    expect(barLines()).toEqual([50, 3050, 6050])
  })

  it.each([
    [2, 2000],
    [16, 250],
  ] as const)('of 1/%d makes a beat last %d ms at 60 (rule P7)', async (unit, beat) => {
    await metronome({ bpm: 60, unit }).start()
    await sound.pass(2)
    expect(times().slice(0, 2)).toEqual([50, 50 + beat])
  })

  it('is none on its own: there a beat is a beat (rule P7)', async () => {
    await metronome({ bpm: 60, beats: 6, accents: [2, 1, 1, 1, 1, 1] }).start()
    await sound.pass(6.5)
    expect(barLines()).toEqual([50, 6050])
  })
})

describe('joining another sound', () => {
  it('says when its next bar line is that has not been handed to the browser yet (rule P3)', async () => {
    const m = metronome({ subdivision: 2 })
    expect(m.nextBarTime()).toBeUndefined()
    await m.start()
    expect(m.nextBarTime()).toBeCloseTo(2.05)
    await sound.pass(1.4)
    expect(m.nextBarTime()).toBeCloseTo(2.05)
    // 150 ms before the bar line it is handed over already, so the next one is a bar later.
    await sound.pass(0.5)
    expect(m.nextBarTime()).toBeCloseTo(4.05)
    m.stop()
    expect(m.nextBarTime()).toBeUndefined()
  })

  it('stops at a bar line, up to which it clicks (rule P3)', async () => {
    const m = metronome()
    await m.start()
    await sound.pass(0.5)
    m.endAtBar()
    await sound.pass(1)
    expect(m.isRunning).toBe(true)
    await sound.pass(2)
    expect(times()).toEqual([50, 550, 1050, 1550])
    expect([m.isRunning, sound.ticking]).toEqual([false, false])
  })

  it('stops at the bar line also when the tempo has moved it (rule P3)', async () => {
    const m = metronome()
    await m.start()
    await sound.pass(0.5)
    m.endAtBar()
    // Of the four beats two are handed over, and the third comes when it was going to.
    m.update({ ...defaultSettings, bpm: 60 })
    expect(m.nextBarTime()).toBeCloseTo(3.05)
    await sound.pass(4)
    expect(times()).toEqual([50, 550, 1050, 2050])
  })

  it('does not stop at a bar line that it is told to go on over (rule P4)', async () => {
    const m = metronome()
    await m.start()
    await sound.pass(0.5)
    m.endAtBar()
    m.endAtBar(false)
    await sound.pass(2)
    expect(times()).toEqual([50, 550, 1050, 1550, 2050, 2550])
  })

  it('keeps the time in silence, and clicks from the next click on that is still to come (rule P4)', async () => {
    const m = metronome()
    await m.start({ at: 0.25, muted: true })
    await sound.pass(0.65)
    expect([times(), m.isRunning]).toEqual([[], true])
    // The one at 750 is 100 ms away, and its time was kept already.
    m.mute(false)
    await sound.pass(0.7)
    expect(times()).toEqual([750, 1250])
  })

  it('starts between two beats (rule P4)', async () => {
    await metronome({ subdivision: 2 }).start({ at: 0.25, beat: 3, sub: 1 })
    await sound.pass(0.9)
    expect(times()).toEqual([250, 500, 750, 1000])
    expect(barLines()).toEqual([500])
  })

  it('starts at a time and a beat, and counts on from there (rule P4)', async () => {
    await metronome().start({ at: 1.25, beat: 2 })
    await sound.pass(3)
    expect(times()).toEqual([1250, 1750, 2250, 2750])
    expect(barLines()).toEqual([2250])
  })

  it('started for a time that has passed, it is in time all the same (rule P4)', async () => {
    const first = metronome()
    await first.start()
    await sound.pass(2)
    first.stop()
    const before = sound.asked.length
    await metronome().start({ at: 1.25, beat: 2 })
    await sound.pass(1)
    expect(sound.asked.slice(before).map(({ at }) => at)).toEqual([2.25, 2.75])
    expect(sound.asked[before].pitch).toBe(ACCENT)
  })
})
