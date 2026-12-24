import { expect, test } from 'vitest'
import type { Region } from '../library'
import { type Decoded, LONGEST, type Mixed, startMix, STORED_PEAK } from '../mix'

const RATE = 48000
const sound = (left: number[] | Float32Array, right?: number[] | Float32Array, rate = RATE): Decoded => ({ rate, channels: [left, ...(right ? [right] : [])].map((channel) => Float32Array.from(channel)) })
const tone = (frequency: number, frames: number, rate = RATE) => Float32Array.from({ length: frames }, (_, frame) => Math.sin((2 * Math.PI * frequency * frame) / rate) / 2)
const mixOf = (velocity: number, ...parts: [region: Partial<Region>, sound: Decoded, fileRate?: number][]) => {
  const mixing = startMix(velocity)
  for (const [region, decoded, fileRate] of parts) Array.from(mixing.add({ sample: '', ...region }, decoded, fileRate))
  return mixing.finish()
}

/** One channel of a mix as loud as it was before it was brought to the common peak. */
const heard = ({ data, peak }: Mixed, channel = 0) =>
  Array.from({ length: data.samples.length / data.channels }, (_, frame) => (data.samples[frame * data.channels + Math.min(channel, data.channels - 1)] / 32767 / STORED_PEAK) * peak)
const near = (values: number[]) => values.map((value) => expect.closeTo(value, 3))
const inDb = (factor: number) => 20 * Math.log10(factor)

/** The strongest frequency in the middle of a sound, by how often it crosses zero. */
function frequencyOf(values: number[], rate: number): number {
  const middle = values.slice(Math.floor(values.length / 4), Math.floor((values.length * 3) / 4))
  const crossings = middle.flatMap((value, index) => (index > 0 && middle[index - 1] < 0 && value >= 0 ? [index - 1 + middle[index - 1] / (middle[index - 1] - value)] : []))
  return (rate * (crossings.length - 1)) / (crossings.at(-1)! - crossings[0])
}

test('one microphone in the middle comes out as it is: mono, 16 bit, at the peak all samples have (rule I7)', () => {
  const mixed = mixOf(127, [{}, sound([0.1, -0.4, 0.2])])!
  expect(mixed).toMatchObject({ peak: expect.closeTo(0.4), seconds: 3 / RATE, data: { kind: 'pcm16', rate: RATE, channels: 1 } })
  expect(mixed.data.samples).toBeInstanceOf(Int16Array)
  expect(Math.max(...mixed.data.samples.map(Math.abs))).toBe(Math.round(STORED_PEAK * 32767))
  expect(heard(mixed)).toEqual(near([0.1, -0.4, 0.2]))
})

test('microphones are added up at their own levels (rule I7)', () => {
  const mixed = mixOf(127, [{ level: -6.0206 }, sound([0.4, 0, 0.2])], [{ level: 6.0206 }, sound([0, 0.1])])!
  expect(heard(mixed)).toEqual(near([0.2, 0.2, 0.1]))
})

test('a microphone to the side is heard there, as loud as in the middle (rule I7)', () => {
  const left = mixOf(127, [{ pan: -1 }, sound([0.4])])!
  expect(left.data.channels).toBe(2)
  expect(heard(left, 0)).toEqual(near([0.4 * Math.SQRT2]))
  expect(heard(left, 1)).toEqual(near([0]))
  const power = (pan: number) => {
    const mixed = mixOf(127, [{ pan }, sound([0.4])])!
    return heard(mixed, 0)[0] ** 2 + heard(mixed, 1)[0] ** 2
  }
  expect(power(0.3)).toBeCloseTo(power(0), 3)
})

test('a stereo file stays stereo, and two mono files on the two sides become it (rule I7)', () => {
  const stereo = mixOf(127, [{}, sound([0.4, 0.1], [0.2, 0.3])])!
  expect([heard(stereo, 0), heard(stereo, 1)]).toEqual([near([0.4, 0.1]), near([0.2, 0.3])])
  const pair = mixOf(127, [{ pan: -1 }, sound([0.4, 0.1])], [{ pan: 1 }, sound([0.2, 0.3])])!
  expect([heard(pair, 0), heard(pair, 1)]).toEqual([near([0.4, 0.1].map((value) => value * Math.SQRT2)), near([0.2, 0.3].map((value) => value * Math.SQRT2))])
})

test('a stereo file with the same on both sides is stored as mono, in half the room', () => {
  expect(mixOf(127, [{}, sound([0.4, 0.1], [0.4, 0.1])])!.data.channels).toBe(1)
})

test('loudness follows the velocity by its square, or as the library says', () => {
  expect(mixOf(64, [{}, sound([0.5])])!.peak).toBeCloseTo(0.5 * (64 / 127) ** 2)
  expect(mixOf(64, [{ loudness: () => 1 }, sound([0.5])])!.peak).toBeCloseTo(0.5)
})

test('only the frames between offset and end are played, counted at the rate of the file (rule I7)', () => {
  expect(heard(mixOf(127, [{ offset: 1, end: 3 }, sound([0.4, 0.3, 0.2, 0.1])])!)).toEqual(near([0.3, 0.2]))
  // Decoded at half the rate that the library counts in.
  expect(heard(mixOf(127, [{ offset: 2, end: 6 }, sound([0.4, 0.3, 0.2, 0.1]), 2 * RATE])!)).toEqual(near([0.3, 0.2]))
})

test('tuning makes it higher and shorter (rule I7)', () => {
  const mixed = mixOf(127, [{ cents: 1200 }, sound(tone(440, RATE))])!
  expect(mixed.seconds).toBeCloseTo(0.5, 2)
  expect(frequencyOf(heard(mixed), RATE)).toBeCloseTo(880, 0)
  expect(mixed.peak).toBeCloseTo(0.5, 2)
  expect(frequencyOf(heard(mixOf(127, [{ cents: -100 }, sound(tone(440, RATE))])!), RATE)).toBeCloseTo(440 * 2 ** (-1 / 12), 0)
})

test('what gets too high for the sample by tuning is left out and does not come back as another tone', () => {
  const values = heard(mixOf(127, [{ cents: 1200 }, sound(tone(15000, RATE))])!)
  // Its abrupt beginning and end have low tones too. Those stay.
  expect(inDb(Math.max(...values.slice(1000, -1000).map(Math.abs)))).toBeLessThan(-60)
})

test('regions of different rates keep their pitch and length', () => {
  const mixed = mixOf(127, [{}, sound(tone(440, 22050, 22050), undefined, 22050)], [{}, sound(tone(440, 44100, 44100), undefined, 44100)])!
  expect(mixed.data.rate).toBe(44100)
  expect(mixed.seconds).toBeCloseTo(1, 2)
  expect(frequencyOf(heard(mixed), 44100)).toBeCloseTo(440, 0)
  expect(mixed.peak).toBeCloseTo(1, 1)
})

test('a sound of 96 kHz is stored at 48', () => {
  const mixed = mixOf(127, [{}, sound(tone(440, 96000, 96000), undefined, 96000)])!
  expect([mixed.data.rate, mixed.seconds]).toEqual([48000, expect.closeTo(1, 2)])
})

test('a long sound is cut at 10 s and fades out before (rule I7)', () => {
  const mixed = mixOf(127, [{}, sound(new Float32Array(15 * RATE).fill(0.5))])!
  const values = heard(mixed)
  expect(mixed.seconds).toBeCloseTo(LONGEST, 2)
  expect(values[9.4 * RATE]).toBeCloseTo(0.5, 3)
  expect(values[9.75 * RATE]).toBeCloseTo(0.25, 2)
  expect(Math.abs(values.at(-1)!)).toBeLessThan(0.001)
})

test('a sound that ends before that does not fade, and silence at its end is not stored', () => {
  const mixed = mixOf(127, [{}, sound([0.5, 0.4, 0, 0, 0])])!
  expect(heard(mixed)).toEqual(near([0.5, 0.4]))
})

test('an envelope: delay, attack, hold, a fall that is even in dB, and where it ends', () => {
  const mixed = mixOf(127, [{ envelope: { delay: 0.1, attack: 0.1, hold: 0.1, decay: 1, sustain: 0.1 } }, sound(new Float32Array(RATE).fill(0.5))])!
  const at = (seconds: number) => heard(mixed)[Math.round(seconds * RATE)]
  expect(at(0.05)).toBeCloseTo(0, 4)
  expect(at(0.15)).toBeCloseTo(0.25, 3)
  expect(at(0.25)).toBeCloseTo(0.5, 3)
  expect(inDb(at(0.4) / 0.5)).toBeCloseTo(-10, 0)
  expect(at(0.9)).toBeCloseTo(0.05, 3)
})

test('a loop goes on until the envelope has faded it out', () => {
  const mixed = mixOf(127, [{ loop: { from: 2, end: 4 }, envelope: { decay: 1, sustain: 0 } }, sound([0.1, 0.2, 0.5, -0.5])])!
  const values = heard(mixed)
  expect(values.slice(0, 7).map(Math.sign)).toEqual([1, 1, 1, -1, 1, -1, 1])
  expect(mixed.seconds).toBeGreaterThan(0.8)
  expect(mixed.seconds).toBeLessThan(1.1)
})

test('silence, an empty sound and numbers that are none give nothing, and no error', () => {
  expect(mixOf(127)).toBeNull()
  expect(mixOf(127, [{}, sound([0, 0])])).toBeNull()
  expect(mixOf(127, [{}, sound([])])).toBeNull()
  expect(mixOf(127, [{}, { rate: RATE, channels: [] }])).toBeNull()
  expect(mixOf(127, [{ offset: 10, end: 5 }, sound([0.5])])).toBeNull()
  expect(mixOf(127, [{}, sound([Number.POSITIVE_INFINITY])])).toBeNull()
  expect(mixOf(127, [{}, sound([0.5, Number.NaN, 0.5])])!.data.samples).toHaveLength(3)
  expect(mixOf(127, [{ level: Number.NaN, pan: 7, cents: 1e9 }, sound([0.5])])).not.toBeNull()
})
