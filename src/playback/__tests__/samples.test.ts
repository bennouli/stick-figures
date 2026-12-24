import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openSound } from '../../audio/output'
import type { SampleData, SoundSource } from '../../sounds/model'
import { pcm } from '../../test/importedSets'
import { removeSound, sound, standInSound } from '../../test/sound'
import { DecodedSamples } from '../samples'

beforeEach(standInSound)
afterEach(removeSound)

const encoded = (sample: string, seconds: number): SampleData => ({ kind: 'encoded', bytes: new TextEncoder().encode(JSON.stringify({ sample, seconds, channels: 1 })).buffer })
/** A sound set that has every sample it is asked for, each a second long, which is 192,000 bytes. */
const source = (id = 'a'): SoundSource => ({ set: { id, name: id, drums: {} }, sample: vi.fn(async (key: string) => encoded(key, 1)) })
const ctx = async () => (await openSound()).ctx
const goesOn = new AbortController().signal

it('reads and decodes a sample once, and gives it again also for another context (rule C5)', async () => {
  const samples = new DecodedSamples()
  const from = source()
  const first = await samples.load(from, ['x', 'y'], await ctx(), goesOn)
  const again = await samples.load(from, ['y', 'x'], new AudioContext(), goesOn)
  expect(again.get('x')).toBe(first.get('x'))
  expect([sound.decoded, vi.mocked(from.sample).mock.calls.length]).toEqual([2, 2])
})

it('keeps the samples of two sound sets apart', async () => {
  const samples = new DecodedSamples()
  const [a, b] = [await samples.load(source('a'), ['x'], await ctx(), goesOn), await samples.load(source('b'), ['x'], await ctx(), goesOn)]
  expect(a.get('x')).not.toBe(b.get('x'))
})

it('lets go of what was not asked for the longest, once there is too much (rule S5)', async () => {
  const samples = new DecodedSamples(3 * 192_000)
  const from = source()
  for (const some of [['1', '2'], ['3'], ['1'], ['4']]) await samples.load(from, some, await ctx(), goesOn)
  expect(sound.decoded).toBe(4)
  await samples.load(from, ['1', '3', '4'], await ctx(), goesOn)
  expect(sound.decoded).toBe(4)
  await samples.load(from, ['2'], await ctx(), goesOn)
  expect(sound.decoded).toBe(5)
})

it('keeps 128 MB in the app, which are three of these and not four (rule S5)', async () => {
  const samples = new DecodedSamples()
  // 200 seconds are 38.4 MB.
  const from: SoundSource = { ...source(), sample: vi.fn(async (key: string) => encoded(key, 200)) }
  for (const each of ['1', '2', '3']) await samples.load(from, [each], await ctx(), goesOn)
  await samples.load(from, ['1', '2', '3'], await ctx(), goesOn)
  expect(sound.decoded).toBe(3)
  await samples.load(from, ['4'], await ctx(), goesOn)
  await samples.load(from, ['2', '3', '4'], await ctx(), goesOn)
  expect(sound.decoded).toBe(4)
  await samples.load(from, ['1'], await ctx(), goesOn)
  expect(sound.decoded).toBe(5)
})

it('decodes four at a time at most', async () => {
  sound.decoding = 'when let'
  const from = source()
  const loading = new DecodedSamples().load(from, ['1', '2', '3', '4', '5', '6'], await ctx(), goesOn)
  await vi.waitFor(() => expect(from.sample).toHaveBeenCalledTimes(4))
  await sound.letDecode()
  await vi.waitFor(() => expect(from.sample).toHaveBeenCalledTimes(6))
  await sound.letDecode()
  expect((await loading).size).toBe(6)
})

it('reads 16-bit samples of an imported set, channel by channel', async () => {
  const stereo: SampleData = { ...pcm(16384, -32768, 0, 8192), channels: 2 }
  const loaded = await new DecodedSamples().load({ ...source(), sample: async () => stereo }, ['x'], await ctx(), goesOn)
  const buffer = loaded.get('x')!
  expect([buffer.length, buffer.numberOfChannels, buffer.sampleRate]).toEqual([2, 2, 44100])
  expect([...buffer.getChannelData(0), ...buffer.getChannelData(1)]).toEqual([0.5, 0, -1, 0.25])
})

it('fails when a sample cannot be read or decoded, and when it is cancelled (rule P12)', async () => {
  const samples = new DecodedSamples()
  await expect(samples.load({ ...source(), sample: () => Promise.reject(new Error('gone')) }, ['x'], await ctx(), goesOn)).rejects.toThrow('gone')
  await expect(samples.load(source(), ['x'], await ctx(), AbortSignal.abort())).rejects.toThrow()
  sound.decoding = 'never'
  await expect(samples.load(source(), ['y'], await ctx(), goesOn)).rejects.toThrow()
})
