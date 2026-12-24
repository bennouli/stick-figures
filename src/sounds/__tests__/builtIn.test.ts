import { expect, test, vi } from 'vitest'
import { type Instrument, KIT } from '@/exercise/model'
import file from '../files/big-rusty-drums.zip?url&inline'
import licence from '../files/big-rusty-drums-licence.txt?raw'
import { BUILT_IN, openBuiltIn } from '../builtIn'
import { startChoosing } from '../choose'
import { MOST_DECODED, samplesToDecode } from '../toDecode'

/** The built-in set as the app opens it, with the real file as what the network answers. */
function open() {
  const bytes = Uint8Array.from(atob(file.slice(file.indexOf(',') + 1)), (char) => char.charCodeAt(0))
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(bytes)))
  return openBuiltIn()
}

const DRUMS = Object.keys(KIT) as Instrument[]
const takesOf = ({ set }: Awaited<ReturnType<typeof open>>) => Object.values(set.drums).flatMap(({ layers }) => layers.flatMap((layer) => layer.takes))

test('the built-in sound set has a sound of its own for every drum, for every velocity (rule S6)', async () => {
  const { set } = await open()
  expect(Object.keys(set.drums).sort()).toEqual([...DRUMS].sort())
  for (const { layers } of Object.values(set.drums)) {
    const tops = layers.map((layer) => layer.upTo)
    expect(tops).toEqual([...new Set(tops)].sort((a, b) => a - b))
    expect(tops.at(-1)).toBe(127)
    for (const layer of layers) expect(layer.takes.length).toBeGreaterThan(1)
  }
})

test('every sample of it can be read, and is AAC in an MP4 file that Safari takes for one (rule S6)', async () => {
  const source = await open()
  const samples = takesOf(source).map((take) => take.sample)
  expect(new Set(samples).size).toBe(112)
  for (const sample of samples) {
    const data = await source.sample(sample)
    if (data.kind !== 'encoded') throw new Error(sample)
    const text = new TextDecoder('latin1').decode(data.bytes)
    expect(text.slice(4, 8)).toBe('ftyp')
    // Among the brands the header names, one has to begin with "mp4".
    expect(text.slice(8, new DataView(data.bytes).getUint32(0))).toContain('mp4')
    expect(text).toContain('mp4a')
  }
})

test('it has the one shape of a sound set: layers with their levels and takes, a name and the licence (rules S1 and S6)', async () => {
  const { set } = await open()
  expect(set).toMatchObject(BUILT_IN)
  expect(set.licence).toBe(licence)
  expect(licence).toContain('Karoryfer')
  expect(licence).toContain('CC0 1.0 Universal')
  expect(set.drums.kick!.layers[0]).toEqual({
    upTo: 45,
    takes: [1, 2, 3].map((take) => ({ sample: `kick-1-${take}.m4a`, gain: expect.closeTo(0.2, 1), seconds: 0.7, channels: 1 })),
  })
})

test('rimshot, cross-stick, hi-hats and ride are raised over how they were recorded (rule S7)', async () => {
  const { set } = await open()
  const decibels = (drum: Instrument) => 20 * Math.log10(set.drums[drum]!.layers.at(-1)!.takes[0].gain)
  // The first number is what was measured in the recordings: the peak of the hardest layer's first take, in dB.
  expect(decibels('snare')).toBeCloseTo(-0.8, 0)
  expect(decibels('snareRim')).toBeCloseTo(-2.8 + 6, 0)
  expect(decibels('snareCrossStick')).toBeCloseTo(-11.2 + 4, 0)
  expect(decibels('hihatPedal')).toBeCloseTo(-6.8 + 3, 0)
  expect(decibels('hihat')).toBeCloseTo(-5.7 + 3, 0)
  expect(decibels('hihatHalf')).toBeCloseTo(-4 + 3, 0)
  expect(decibels('hihatOpen')).toBeCloseTo(-6.3 + 3, 0)
  expect(decibels('ride')).toBeCloseTo(-5.4 + 4, 0)
})

test('an exercise with every drum at every velocity has room for all of its samples (rule S5)', async () => {
  const source = await open()
  const strokes = DRUMS.flatMap((drum) => Array.from({ length: 127 }, (_, i) => ({ drum, velocity: i + 1 })))
  const samples = samplesToDecode(source.set, strokes, 48_000)
  expect(samples).toHaveLength(112)
  const seconds = takesOf(source).reduce((sum, take) => sum + take.seconds * take.channels, 0)
  expect(seconds * 48_000 * 4).toBeLessThan(MOST_DECODED)
})

test('a stroke on any drum finds a sample that can be read', async () => {
  const source = await open()
  const choose = startChoosing(source.set)
  for (const drum of DRUMS) await expect(source.sample(choose(drum, 90)!.sample)).resolves.toMatchObject({ kind: 'encoded' })
})

test('without the file, or with something else in its place, opening it fails', async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  await expect(openBuiltIn()).rejects.toThrow()
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('Not found', { status: 404 })))
  await expect(openBuiltIn()).rejects.toThrow()
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('<!doctype html>')))
  await expect(openBuiltIn()).rejects.toThrow()
})

test('a sample it does not have cannot be read', async () => {
  await expect((await open()).sample('cowbell')).rejects.toThrow()
})
