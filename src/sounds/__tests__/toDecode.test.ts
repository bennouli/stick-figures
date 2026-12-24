import { expect, test } from 'vitest'
import type { Instrument } from '@/exercise/model'
import { drumSound, soundSet } from '@/test/sounds'
import { samplesToDecode } from '../toDecode'

const RATE = 48_000
/** What a second of stereo takes decoded at 48 kHz: two channels of 32-bit numbers. */
const SECOND = 384_000

const set = soundSet({
  kick: drumSound('kick', [[60, 0.3], [127, 1, 1]]),
  snare: drumSound('snare', [[60, 0.3, 0.3], [127, 1, 1, 1]]),
  crash: drumSound('crash', [[127, 1, 1]]),
})

const strokes = (...list: [Instrument, velocity: number, times?: number][]) => list.flatMap(([drum, velocity, times = 1]) => Array.from({ length: times }, () => ({ drum, velocity })))

test('only the drums and layers the exercise uses are decoded (rule S5)', () => {
  expect(samplesToDecode(set, strokes(['snare', 90]), RATE).sort()).toEqual(['snare-2-1', 'snare-2-2', 'snare-2-3'])
  expect(samplesToDecode(set, [], RATE)).toEqual([])
})

test('first comes one sample for each drum, then one for each layer, then further takes, what is played most first (rule S5)', () => {
  const played = strokes(['kick', 90, 4], ['crash', 90], ['snare', 40, 6], ['snare', 90, 2])
  expect(samplesToDecode(set, played, RATE)).toEqual([
    ...['snare-1-1', 'kick-2-1', 'crash-1-1'],
    'snare-2-1',
    ...['snare-1-2', 'kick-2-2', 'crash-1-2', 'snare-2-2'],
    'snare-2-3',
  ])
})

test('when room runs out, takes are left out first and then layers (rule S5)', () => {
  const played = strokes(['kick', 90, 4], ['crash', 90], ['snare', 40, 6], ['snare', 90, 2])
  expect(samplesToDecode(set, played, RATE, 5 * SECOND)).toEqual(['snare-1-1', 'kick-2-1', 'crash-1-1', 'snare-2-1', 'snare-1-2'])
  expect(samplesToDecode(set, played, RATE, 3.5 * SECOND)).toEqual(['snare-1-1', 'kick-2-1', 'crash-1-1'])
})

test('at most 128 MB are decoded, counted at the rate and with the channels they are decoded with (rule S5)', () => {
  // 100 takes of 10 seconds: 3.84 MB each in stereo at 48 kHz, half of it in mono, twice as much at 96 kHz.
  const long = (channels: 1 | 2) => soundSet({ ride: drumSound('ride', [[127, ...Array<number>(100).fill(1)]], { seconds: 10, channels }) })
  const count = (channels: 1 | 2, rate: number) => samplesToDecode(long(channels), strokes(['ride', 90]), rate).length
  expect([count(2, 48_000), count(1, 48_000), count(2, 96_000)]).toEqual([33, 66, 16])
})

test('for a drum without a sound its stand-in is decoded (rule S8)', () => {
  expect(samplesToDecode(set, strokes(['splash', 90], ['crash', 90]), RATE)).toEqual(['crash-1-1', 'crash-1-2'])
})

test('a sample that two layers share is decoded once', () => {
  const [layer] = drumSound('kick', [[60, 1]]).layers
  const shared = soundSet({ kick: { layers: [layer, { ...layer, upTo: 127 }] } })
  expect(samplesToDecode(shared, strokes(['kick', 40], ['kick', 90]), RATE)).toEqual(['kick-1-1'])
})
