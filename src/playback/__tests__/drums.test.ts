import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Instrument } from '../../exercise/model'
import type { SoundSet } from '../../sounds/model'
import { openSound } from '../../audio/output'
import { removeSound, sound, standInSound } from '../../test/sound'
import { drumSound, soundSet, soundSetOf } from '../../test/sounds'
import { openDrums } from '../drums'

beforeEach(standInSound)
afterEach(removeSound)

/** Drums whose samples are all ready, each `seconds` long. */
async function drums(set: SoundSet, { seconds = 1, volume = 1 } = {}) {
  const opened = await openSound()
  const names = Object.values(set.drums).flatMap(({ layers }) => layers.flatMap(({ takes }) => takes.map(({ sample }) => sample)))
  const samples = new Map(names.map((sample) => [sample, Object.assign(opened.ctx.createBuffer(1, seconds * 48000, 48000), { sample })]))
  const made = openDrums(opened, set, samples, volume)
  return { ...made, hit: (drum: Instrument, at: number, velocity = 127, tick?: number) => made.strike({ drum, velocity, tick }, at) }
}

/** What was struck: the sample, when it begins, and when it is cut off, in milliseconds. */
const struck = () => sound.asked.map(({ sample, at, until }) => [sample, Math.round(at * 1000), Math.round(until * 1000)])

describe('a stroke', () => {
  it('has the level of its velocity, 6 dB below full, and that of the volume (rules C2 and S2)', async () => {
    const d = await drums(soundSet({ snare: drumSound('snare', [[60, 0.25], [127, 0.8]]) }), { volume: 0.5 })
    d.hit('snare', 1, 127)
    d.hit('snare', 2, 60)
    d.setVolume(1)
    d.hit('snare', 3, 127)
    expect(sound.asked.map(({ sample }) => sample)).toEqual(['snare-2-1', 'snare-1-1', 'snare-2-1'])
    const [loud, soft, louder] = sound.asked.map(({ level }) => level)
    expect(loud).toBeCloseTo(0.8 * 0.501 * 0.5)
    expect(soft).toBeCloseTo(0.25 * 0.501 * 0.5)
    expect(louder).toBeCloseTo(0.8 * 0.501)
  })

  it('takes the takes in turn, which start over with each run (rule S2)', async () => {
    const set = soundSet({ kick: drumSound('kick', [[127, 1, 1]]) })
    const first = await drums(set)
    for (const at of [1, 2, 3]) first.hit('kick', at)
    const second = await drums(set)
    second.hit('kick', 4)
    expect(sound.asked.map(({ sample }) => sample)).toEqual(['kick-1-1', 'kick-1-2', 'kick-1-1', 'kick-1-1'])
  })

  it('of a drum without a sound is that of its stand-in, faded out where that says so (rule S8)', async () => {
    const d = await drums(soundSetOf('hihatOpen'))
    d.hit('hihat', 1)
    d.hit('hihatOpen', 3)
    expect(struck()).toEqual([
      ['hihatOpen-1-1', 1000, 1120],
      ['hihatOpen-1-1', 3000, Infinity],
    ])
  })

  it('without anything to play it with makes no sound', async () => {
    const d = await drums(soundSetOf('kick'))
    d.hit('crash', 1)
    expect(sound.asked).toEqual([])
  })
})

describe('the hi-hat', () => {
  const HATS = soundSetOf('hihat', 'hihatHalf', 'hihatOpen', 'hihatPedal', 'snare')
  /** When the first is cut off that is struck at 1 s, with the second struck at 1.5 s. */
  async function stoppedAt(first: Instrument, second: Instrument, set = HATS) {
    const d = await drums(set)
    d.hit(first, 1)
    d.hit(second, 1.5)
    return sound.asked.at(-2)!.until
  }

  it.each<[Instrument, Instrument]>([
    ['hihatOpen', 'hihat'],
    ['hihatOpen', 'hihatHalf'],
    ['hihatOpen', 'hihatPedal'],
    ['hihatHalf', 'hihat'],
    ['hihatHalf', 'hihatHalf'],
    ['hihatHalf', 'hihatPedal'],
    ['hihatHalf', 'hihatOpen'],
  ])('%s is stopped by %s within 20 ms (rule S3)', async (sounding, striking) => {
    expect(await stoppedAt(sounding, striking)).toBeCloseTo(1.52)
  })

  it.each<[Instrument, Instrument]>([
    ['hihatOpen', 'hihatOpen'],
    ['hihatOpen', 'snare'],
    ['hihat', 'hihatPedal'],
    ['snare', 'hihat'],
  ])('%s is not stopped by %s (rule S3)', async (sounding, striking) => {
    expect(await stoppedAt(sounding, striking)).toBe(Infinity)
  })

  it('is stopped also when it borrows its sound (rules S3 and S8)', async () => {
    expect(await stoppedAt('hihatOpen', 'hihat', soundSetOf('crash', 'hihat'))).toBeCloseTo(1.52)
  })

  it('sounds with what is struck at the same time (rule S3)', async () => {
    const d = await drums(HATS)
    d.hit('hihatOpen', 1)
    d.hit('hihatPedal', 1)
    expect(sound.asked[0].until).toBe(Infinity)
  })
})

describe('a muted drum', () => {
  const only = (muted: Instrument) => (drum: Instrument) => drum === muted

  it('is not heard, until it is no longer muted', async () => {
    const d = await drums(soundSetOf('kick', 'snare'))
    d.mute(only('kick'))
    d.hit('kick', 1)
    d.hit('snare', 1)
    d.mute(() => false)
    d.hit('kick', 2)
    expect(struck()).toEqual([
      ['snare-1-1', 1000, Infinity],
      ['kick-1-1', 2000, Infinity],
    ])
  })

  it('is silent at once, also what was handed to the browser before', async () => {
    const d = await drums(soundSetOf('ride', 'snare'))
    d.hit('ride', 0)
    d.hit('snare', 0.05)
    d.hit('ride', 0.1)
    d.mute(only('ride'))
    expect(struck()).toEqual([
      ['ride-1-1', 0, 20],
      ['snare-1-1', 50, Infinity],
      ['ride-1-1', 100, 0],
    ])
  })

  it('still closes the hi-hat, as it does for whoever plays it: the pedal stops an open one (rule S3)', async () => {
    const d = await drums(soundSetOf('hihatOpen', 'hihatPedal'))
    d.mute(only('hihatPedal'))
    d.hit('hihatOpen', 1)
    d.hit('hihatPedal', 1.5)
    expect(struck()).toEqual([['hihatOpen-1-1', 1000, 1520]])
  })

  it('stops nothing else: not by a choke group of the sound set', async () => {
    const set = soundSetOf('crash', 'hihatOpen')
    set.drums.hihatOpen!.chokeGroup = 7
    set.drums.crash!.chokedBy = [7]
    const d = await drums(set)
    d.mute(only('hihatOpen'))
    d.hit('crash', 1)
    d.hit('hihatOpen', 1.5)
    expect(struck()).toEqual([['crash-1-1', 1000, Infinity]])
  })
})

describe('strokes that are taken back (rule P5)', () => {
  it('are those from a tick on: what has begun fades out, what has not is not heard, and the others ring out', async () => {
    const d = await drums(soundSetOf('ride', 'snare'))
    d.hit('ride', 0, 127, 0)
    // A grace note sounds before its beat, and before the last stroke that stays.
    d.hit('snare', 0.08, 60, 200)
    d.hit('ride', 0.09, 127, 100)
    d.hit('snare', 0.1, 127, 200)
    await sound.pass(0.085)
    d.takeBack(200)
    expect(struck()).toEqual([
      ['ride-1-1', 0, Infinity],
      ['snare-1-1', 80, 105],
      ['ride-1-1', 90, Infinity],
      ['snare-1-1', 100, 85],
    ])
  })
})

describe('the choke groups of a sound set', () => {
  it('stop the sounds that say so (rule S3)', async () => {
    const set = soundSetOf('crash', 'china', 'ride')
    set.drums.china!.chokeGroup = 7
    set.drums.crash!.chokedBy = [7]
    const d = await drums(set)
    d.hit('crash', 1)
    d.hit('ride', 1)
    d.hit('china', 1.5)
    expect(struck()).toEqual([
      ['crash-1-1', 1000, 1520],
      ['ride-1-1', 1000, Infinity],
      ['china-1-1', 1500, Infinity],
    ])
  })
})

describe('too many sounds at once', () => {
  it('of one drum are eight: the oldest fades out over 30 ms (rule S4)', async () => {
    const d = await drums(soundSetOf('ride', 'crash'), { seconds: 20 })
    d.hit('crash', 1)
    for (let i = 0; i < 10; i++) d.hit('ride', 1 + i / 10)
    expect(struck().map(([, , until]) => until)).toEqual([Infinity, 1830, 1930, ...Array(8).fill(Infinity)])
  })

  it('in all are 64 (rule S4)', async () => {
    const all: Instrument[] = ['snare', 'snareRim', 'snareCrossStick', 'tomHigh', 'tomMid', 'tomFloor', 'crash', 'crash2', 'china']
    const d = await drums(soundSetOf(...all), { seconds: 20 })
    for (let i = 0; i < 66; i++) d.hit(all[i % 9], 1 + i / 100)
    expect(struck().filter(([, , until]) => until !== Infinity)).toEqual([
      ['snare-1-1', 1000, 1670],
      ['snareRim-1-1', 1010, 1680],
    ])
  })

  it('do not count what is over by then (rule S4)', async () => {
    const d = await drums(soundSetOf('ride'), { seconds: 0.5 })
    for (let i = 0; i < 20; i++) d.hit('ride', 1 + i / 10)
    expect(sound.asked.every(({ until }) => until === Infinity)).toBe(true)
  })
})

it('are silent within 10 ms, also what was to sound later (rule P8)', async () => {
  const d = await drums(soundSetOf('ride'))
  d.hit('ride', 0)
  d.hit('ride', 0.1)
  d.silence()
  expect(struck()).toEqual([['ride-1-1', 0, 10], ['ride-1-1', 100, 0]])
})
