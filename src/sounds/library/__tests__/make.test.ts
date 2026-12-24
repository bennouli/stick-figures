import { expect, onTestFinished, test, vi } from 'vitest'
import { libraryOf, librarySound, pcmOf, regionFor } from '@/test/library'
import { refusal } from '@/test/zip'
import { UnusableFile } from '../../archive/files'
import type { SampleData } from '../../model'
import { soundSetStore } from '../../store/soundSetStore'
import type { Library } from '../library'
import { type Decode, make, trySound } from '../make'
import type { Mapping } from '../match'
import { STORED_PEAK } from '../mix'

const cannotDecode: Decode = () => Promise.reject(new Error('cannot decode'))
const encoded = (text: string): SampleData => ({ kind: 'encoded', bytes: new TextEncoder().encode(text).buffer })
/** Stands in for the browser: a file is a word, and its sound one frame at the level that the word says. */
const decodeWord: Decode = async (bytes, rate) => {
  const level = Number(new TextDecoder().decode(bytes))
  if (Number.isNaN(level)) throw new Error('cannot decode')
  return { rate, channels: [Float32Array.of(level)] }
}

const both: Mapping = { kick: 'Kick', snare: 'Snare' }
async function made(library: Library, mapping = both, decode = cannotDecode) {
  const samples = new Map<string, SampleData>()
  const result = await make(library, mapping, { decode, keep: async (key, data) => void samples.set(key, data) })
  return { ...result, samples }
}
const kickAndSnare = [librarySound('Kick'), librarySound('Snare')]

test('a sound set with every drum\'s layers and takes, and a sample for each (rules S1, I7)', async () => {
  const snare = librarySound('Snare', {
    regions: [regionFor('soft', 1, 60), ...[0, 1].map((at) => regionFor(`hard ${at}`, 61, 127, { turn: { at, of: 2 } }))],
  })
  const { set, samples, unreadable } = await made({ ...libraryOf([kickAndSnare[0], snare]), licence: 'CC0' })
  expect(set).toMatchObject({ name: 'Test library', licence: 'CC0' })
  expect(Object.keys(set.drums)).toEqual(['kick', 'snare'])
  expect(set.drums.snare!.layers.map(({ upTo, takes }) => [upTo, takes.map(({ sample }) => sample)])).toEqual([[60, ['snare-1-1']], [127, ['snare-2-1', 'snare-2-2']]])
  expect([...samples.keys()]).toEqual(['kick-1-1', 'snare-1-1', 'snare-2-1', 'snare-2-2'])
  expect(set.drums.kick!.layers[0].takes[0]).toMatchObject({ seconds: 4 / 48000, channels: 1 })
  expect(unreadable).toEqual([])
})

test('every sample is stored at one peak, and the gains keep the drums as far apart as in the library', async () => {
  const library = libraryOf([librarySound('Kick'), librarySound('Snare', { regions: [{ sample: 'Snare', level: -20 }] })], { Kick: pcmOf([0.5]), Snare: pcmOf([0.5]) })
  const { set, samples } = await made(library)
  const peaks = [...samples.values()].map((data) => data.kind === 'pcm16' && Math.max(...data.samples) / 32767)
  expect(peaks).toEqual([expect.closeTo(STORED_PEAK, 3), expect.closeTo(STORED_PEAK, 3)])
  const [kick, snare] = [set.drums.kick!, set.drums.snare!].map(({ layers }) => layers[0].takes[0].gain)
  // The loudest stroke of all peaks at full level.
  expect(kick * STORED_PEAK).toBeCloseTo(1, 3)
  expect(snare / kick).toBeCloseTo(0.1, 3)
})

test('a softer layer is as much quieter as the library plays it at that velocity', async () => {
  const kick = librarySound('Kick', { regions: [regionFor('Kick', 1, 64), regionFor('Kick', 65, 127)] })
  const { set } = await made(libraryOf([kick, kickAndSnare[1]]))
  const [soft, hard] = set.drums.kick!.layers.map(({ takes }) => takes[0].gain)
  expect(soft / hard).toBeCloseTo((64 / 127) ** 2, 3)
})

test('of recordings that are faded into one another only those that are heard at the top of a layer are read', async () => {
  const fade = (from: number, to: number) => (velocity: number) => Math.min(1, Math.max(0, (velocity - from) / (to - from)))
  const kick = librarySound('Kick', { regions: [regionFor('soft', 1, 82, { loudness: fade(82, 66) }), regionFor('hard', 66, 127, { loudness: fade(66, 82) })] })
  const library = libraryOf([kick, kickAndSnare[1]])
  const read: string[] = []
  const { set } = await made({ ...library, sample: (key) => (read.push(key), library.sample(key)) })
  expect(set.drums.kick!.layers.map(({ upTo }) => upTo)).toEqual([65, 82, 127])
  expect(read).toEqual(['soft', 'hard', 'hard', 'Snare'])
})

test('files are decoded at their own rate and one at a time', async () => {
  let atOnce = 0
  const decode = vi.fn<Decode>(async (_bytes, rate) => {
    expect(++atOnce).toBe(1)
    await Promise.resolve()
    atOnce--
    return { rate, channels: [Float32Array.of(0.5)] }
  })
  const regions = ['close', 'room'].map((sample) => ({ sample }))
  const flac = new Uint8Array(42)
  flac.set(new TextEncoder().encode('fLaC'))
  new DataView(flac.buffer).setUint32(18, 32000 << 12)
  await made(libraryOf([librarySound('Kick', { regions }), kickAndSnare[1]], { close: { kind: 'encoded', bytes: flac.buffer }, room: encoded('no header') }), both, decode)
  expect(decode.mock.calls.map(([, rate]) => rate)).toEqual([32000, 44100])
})

test('what cannot be read or decoded is named once, and the rest is used (rule I10)', async () => {
  const library = libraryOf(
    [librarySound('Kick', { regions: [{ sample: 'kick.ogg' }, { sample: 'kick.wav' }] }), kickAndSnare[1], librarySound('Crash', { regions: [regionFor('crash.ogg', 1, 60), regionFor('crash.ogg', 61, 127)] })],
    { 'kick.ogg': encoded('Vorbis'), 'kick.wav': encoded('0.5'), Snare: encoded('0.5'), 'crash.ogg': encoded('Vorbis') },
  )
  const { set, unreadable } = await made(library, { ...both, crash: 'Crash' }, decodeWord)
  expect(unreadable).toEqual(['kick.ogg', 'crash.ogg'])
  expect(Object.keys(set.drums)).toEqual(['kick', 'snare'])
})

test('a small file that would become a very large sound is not decoded, and named (rules I4, I10)', async () => {
  // A header alone, which says that it has 4 minutes of silence in stereo at 96 kHz, or 2.
  const silence = (minutes: number): SampleData => {
    const flac = new DataView(new ArrayBuffer(42))
    new Uint8Array(flac.buffer).set(new TextEncoder().encode('fLaC'))
    flac.setUint32(18, (96000 << 12) | (1 << 9) | (15 << 4))
    flac.setUint32(22, minutes * 60 * 96000)
    return { kind: 'encoded', bytes: flac.buffer }
  }
  const decode = vi.fn<Decode>(async (_bytes, rate) => ({ rate, channels: [Float32Array.of(0.5)] }))
  const library = libraryOf([...kickAndSnare, librarySound('Crash'), librarySound('Ride')], { Crash: silence(4), Ride: silence(2) })
  const { set, unreadable } = await made(library, { ...both, crash: 'Crash', ride: 'Ride' }, decode)
  expect(unreadable).toEqual(['Crash'])
  expect(Object.keys(set.drums)).toEqual(['kick', 'snare', 'ride'])
  expect(decode).toHaveBeenCalledOnce()
  expect(await trySound(library, 'Crash', { decode })).toEqual({ sample: null, unreadable: ['Crash'] })
})

test('a file that is broken in the archive counts as one that cannot be read, another error does not (rule I10)', async () => {
  const library = libraryOf([...kickAndSnare, librarySound('Ride')])
  const failing = (error: Error): Library => ({ ...library, sample: (key) => (key === 'Ride' ? Promise.reject(error) : library.sample(key)) })
  expect((await made(failing(new UnusableFile('broken')), { ...both, ride: 'Ride' })).unreadable).toEqual(['Ride'])
  await expect(made(failing(new TypeError('a mistake of ours')), { ...both, ride: 'Ride' })).rejects.toThrow('a mistake of ours')
})

test('without a kick or a snare it is refused with a sentence, also when they cannot be decoded (rules I6, I10)', async () => {
  const library = libraryOf(kickAndSnare, { Snare: encoded('Vorbis') })
  expect(await refusal(made(library, { snare: 'Snare' }))).toBe('The library has no sound for the kick.')
  expect(await refusal(made(library, {}))).toBe('The library has no sound for the kick and the snare.')
  expect(await refusal(made(library))).toBe('The library has no sound that can be read for the snare. “Snare” could not be read here.')
  // Silence is no fault of a file.
  expect(await refusal(made(libraryOf(kickAndSnare, { Kick: pcmOf([0]) })))).toBe('The library has no sound that can be read for the kick.')
})

test('of the files of a missing drum some are named, and no others (rule I10)', async () => {
  const files = Array.from({ length: 12 }, (_, index) => `kick ${index + 1}.ogg`)
  const library = libraryOf([librarySound('Kick', { regions: files.map((sample) => ({ sample })) }), kickAndSnare[1], librarySound('Crash')], Object.fromEntries([...files, 'Crash'].map((file) => [file, encoded('Vorbis')])))
  expect(await refusal(made(library, { ...both, crash: 'Crash' }))).toBe('The library has no sound that can be read for the kick. “kick 1.ogg”, “kick 2.ogg”, “kick 3.ogg” and 9 more files could not be read here.')
  const two = libraryOf([librarySound('Kick', { regions: files.slice(0, 2).map((sample) => ({ sample })) }), kickAndSnare[1]], Object.fromEntries(files.map((file) => [file, encoded('Vorbis')])))
  expect(await refusal(made(two))).toMatch(/kick\. “kick 1.ogg” and “kick 2.ogg” could not be read here\.$/)
})

test('a sound that two drums have is made once', async () => {
  const { set, samples } = await made(libraryOf(kickAndSnare), { ...both, snareRim: 'Snare' })
  expect(set.drums.snareRim!.layers).toEqual(set.drums.snare!.layers)
  expect(samples.size).toBe(2)
})

test('what is made can be kept in the store and read again, with a sound that two drums have (rule K1)', async () => {
  const library = libraryOf(kickAndSnare, { Snare: pcmOf([0.5, 0.25]) })
  const added = await soundSetStore().add(async (keep) => (await make(library, { ...both, snareRim: 'Snare' }, { decode: cannotDecode, keep })).set)
  if (added.ended === 'no-room') throw new Error('No room for a test')
  const source = (await soundSetStore().open(added.set.id))!
  const [snare, rim] = [source.set.drums.snare!, source.set.drums.snareRim!].map(({ layers }) => layers[0].takes[0].sample)
  expect(rim).toBe(snare)
  expect(await source.sample(snare)).toMatchObject({ kind: 'pcm16', rate: 48000, channels: 1, samples: { length: 2 } })
})

test('choke groups are kept, in the direction the library has them (rule S3)', async () => {
  const sounds = [...kickAndSnare, librarySound('Closed', { chokeGroups: [7] }), librarySound('Open', { chokeGroups: [8], chokedBy: [7, 99] }), librarySound('Crash', { chokeGroups: [2], chokedBy: [2] })]
  const { drums } = (await made(libraryOf(sounds), { ...both, hihat: 'Closed', hihatOpen: 'Open', crash: 'Crash' })).set
  expect(drums.hihatOpen!.chokedBy).toEqual([drums.hihat!.chokeGroup])
  expect(drums.hihat!.chokedBy).toBeUndefined()
  // Nothing is stopped by the open one.
  expect(drums.hihatOpen!.chokeGroup).toBeUndefined()
  expect(drums.crash!.chokedBy).toEqual([drums.crash!.chokeGroup])
  expect(drums.kick).not.toHaveProperty('chokeGroup')
})

test('100,000 choke groups are compared at once (rule I4)', async () => {
  const groups = Array.from({ length: 100_000 }, (_, index) => index)
  const sounds = kickAndSnare.map((sound) => ({ ...sound, chokeGroups: groups, chokedBy: [...groups.map((group) => -1 - group), 99_999] }))
  const { drums } = (await made(libraryOf(sounds))).set
  expect(drums.kick!.chokedBy).toEqual([drums.kick!.chokeGroup, drums.snare!.chokeGroup])
})

test('progress is told take by take, and each sample is put away before the next is made (rule I8)', async () => {
  const steps: string[] = []
  await make(libraryOf(kickAndSnare), both, {
    decode: cannotDecode,
    keep: async (key) => {
      await Promise.resolve()
      steps.push(key)
    },
    onProgress: (done, of) => steps.push(`${done} of ${of}`),
  })
  expect(steps).toEqual(['kick-1-1', '1 of 2', 'snare-1-1', '2 of 2'])
})

test('it can be cancelled, and nothing is made after that (rule I8)', async () => {
  const cancel = new AbortController()
  const reason = new Error('cancelled')
  const keep = vi.fn(async () => cancel.abort(reason))
  await expect(make(libraryOf(kickAndSnare), both, { decode: cannotDecode, keep, signal: cancel.signal })).rejects.toBe(reason)
  expect(keep).toHaveBeenCalledOnce()
})

test('between two regions that take long the page gets its turn, so that Cancel works (rule I8)', async () => {
  // Every look at the clock finds it a second later.
  let now = 0
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += 1000))
  onTestFinished(() => clock.mockRestore())
  const cancel = new AbortController()
  const read = vi.fn(async () => pcmOf([0.5]))
  const kick = librarySound('Kick', { regions: ['close', 'room', 'far'].map((sample) => ({ sample })) })
  const making = make({ ...libraryOf([kick, kickAndSnare[1]]), sample: read }, both, { decode: cannotDecode, keep: async () => {}, signal: cancel.signal })
  setTimeout(() => cancel.abort(new Error('cancelled')))
  await expect(making).rejects.toThrow('cancelled')
  expect(read).toHaveBeenCalledOnce()
})

test('one loud stroke of any sound can be tried (rule I6)', async () => {
  const cowbell = librarySound('Cowbell', { regions: [regionFor('soft', 1, 60), regionFor('loud', 61, 127)] })
  const library = libraryOf([cowbell, librarySound('Broken')], { soft: pcmOf([0.1]), loud: pcmOf([0.5, 0.5]), Broken: encoded('Vorbis') })
  const { sample } = await trySound(library, 'Cowbell', { decode: cannotDecode })
  expect(sample).toMatchObject({ kind: 'pcm16', samples: { length: 2 } })
  expect(await trySound(library, 'Broken', { decode: cannotDecode })).toEqual({ sample: null, unreadable: ['Broken'] })
})
