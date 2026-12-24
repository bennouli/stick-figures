import { expect, test } from 'vitest'
import { drumSound, soundSet, soundSetOf } from '@/test/sounds'
import { startChoosing } from '../choose'

const snare = soundSet({
  snare: drumSound('snare', [
    [40, 0.1, 0.1],
    [90, 0.4, 0.4, 0.4],
    [127, 1, 1],
  ]),
})

test('a stroke gets the layer its velocity falls into (rule S2)', () => {
  const layerAt = (velocity: number) => startChoosing(snare)('snare', velocity)!.sample
  expect([1, 40, 41, 90, 91, 127].map(layerAt)).toEqual(['snare-1-1', 'snare-1-1', 'snare-2-1', 'snare-2-1', 'snare-3-1', 'snare-3-1'])
})

test('a stroke above the loudest layer gets that one, at its level', () => {
  expect(startChoosing(soundSet({ snare: drumSound('snare', [[100, 0.5]]) }))('snare', 127)).toMatchObject({ sample: 'snare-1-1', gain: 0.5 })
})

test('takes are played in turn, each layer in its own (rule S2)', () => {
  const choose = startChoosing(snare)
  const samples = [90, 90, 127, 90, 90, 127, 127].map((velocity) => choose('snare', velocity)!.sample)
  expect(samples).toEqual(['snare-2-1', 'snare-2-2', 'snare-3-1', 'snare-2-3', 'snare-2-1', 'snare-3-2', 'snare-3-1'])
})

test('turns start over with each run (rule S2)', () => {
  const run = () => {
    const choose = startChoosing(snare)
    return [90, 90].map((velocity) => choose('snare', velocity)!.sample)
  }
  expect(run()).toEqual(run())
})

test('at the top of a layer a take has its own gain', () => {
  const uneven = soundSet({ kick: drumSound('kick', [[60, 0.2], [127, 0.8, 1]]) })
  const choose = startChoosing(uneven)
  expect(choose('kick', 127)!.gain).toBeCloseTo(0.8)
  expect(choose('kick', 127)!.gain).toBeCloseTo(1)
})

test('below the top of a layer the level falls smoothly to that of the layer before (rule S2)', () => {
  const gainAt = (velocity: number) => startChoosing(snare)('snare', velocity)!.gain
  const gains = Array.from({ length: 127 }, (_, i) => gainAt(i + 1))
  for (let i = 1; i < gains.length; i++) {
    expect(gains[i]).toBeGreaterThan(gains[i - 1])
    // No step, also not where one layer ends and the next begins: 0.4 at 90 is hardly more at 91.
    if (i >= 20) expect(gains[i] / gains[i - 1]).toBeLessThan(1.12)
  }
  // Half way between the tops at 40 and 90, half way in dB between their levels: the root of 0.1 times 0.4.
  expect(gainAt(65)).toBeCloseTo(0.2)
})

test('in the softest layer the level falls with the square of the velocity', () => {
  expect(startChoosing(soundSetOf('kick'))('kick', 63.5)!.gain).toBeCloseTo(0.25)
})

test('a layer that is quieter than the one before does not get louder towards it', () => {
  const odd = soundSet({ kick: drumSound('kick', [[60, 1], [127, 0.5]]) })
  expect(startChoosing(odd)('kick', 61)!.gain).toBeCloseTo(0.5)
})

test('only samples that are ready are chosen, from the nearest layer that has one, at the level the velocity asks for (rule S5)', () => {
  const ready = new Set(['snare-1-2', 'snare-2-2'])
  const choose = startChoosing(snare, (sample) => ready.has(sample))
  expect(choose('snare', 90)).toMatchObject({ sample: 'snare-2-2', gain: 0.4 })
  expect(choose('snare', 90)).toMatchObject({ sample: 'snare-2-2' })
  expect(choose('snare', 127)).toMatchObject({ sample: 'snare-2-2', gain: expect.closeTo(1) })
  expect(startChoosing(snare, () => false)('snare', 90)).toBeNull()
})

test('a drum without a sound is played with its stand-in, changed as that asks for (rule S8)', () => {
  const choose = startChoosing(soundSetOf('snare', 'hihatOpen'))
  const closed = choose('hihat', 127)!
  expect(closed).toMatchObject({ drum: 'hihatOpen', sample: 'hihatOpen-1-1' })
  expect(closed.seconds).toBeGreaterThan(0)
  expect(choose('snareRim', 127)!.gain).toBeGreaterThan(1)
  expect(choose('kick', 127)).toBeNull()
})

test('a drum and the one it stands in for take turns together, so that the same take is not heard twice running', () => {
  const choose = startChoosing(snare)
  expect([choose('snare', 127)!.sample, choose('snareRim', 127)!.sample]).toEqual(['snare-3-1', 'snare-3-2'])
})
