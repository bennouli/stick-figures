import { describe, expect, test } from 'vitest'
import { refusal, zipOf } from '@/test/zip'
import { fileOf } from '../../archive/files'
import { openFiles } from '../../archive/open'
import type { Library } from '../library'
import { guess } from '../match'
import { programsIn } from '../readers'

const read = async (...paths: string[]): Promise<Library> => (await programsIn(paths.map((path) => fileOf(new Blob([path]), path))))[0].read()
/** Each sound with its files, and what they are for. */
const soundsIn = async (...paths: string[]) =>
  (await read(...paths)).sounds.map(({ name, regions }) => [name, ...regions.map(({ sample, velocities, turn }) => [sample, ...(velocities ? [velocities.join('-')] : []), ...(turn ? [`${turn.at}/${turn.of}`] : [])].join(' '))])
const drumsIn = async (...paths: string[]) => {
  const library = await read(...paths)
  const { mapping } = guess(library)
  return Object.fromEntries(Object.entries(mapping).map(([drum, id]) => [drum, library.sounds.find((sound) => sound.id === id)!.name]))
}

test('a zip of sound files gives a sound for each, matched by name or by folder (rules I2 and I5)', async () => {
  const zip = await zipOf(['Kick/01.wav', 'Kick/02.wav', 'Hats/closed.flac', 'Hats/open.ogg', 'snare.WAV', 'Read me.txt', '._snare.wav'].map((name) => ({ name, content: name })))
  const [program] = await programsIn((await openFiles([new File([zip], 'Rehearsal.zip')])).files)
  const library = await program.read()
  // Nothing in it has a name for it all.
  expect(library.name).toBe('')
  expect(library.sounds.map(({ name }) => name)).toEqual(['Hats/closed', 'Hats/open', 'Kick/01', 'Kick/02', 'snare'])
  expect(guess(library).mapping).toEqual({ kick: 'Kick/01.wav', hihat: 'Hats/closed.flac', hihatOpen: 'Hats/open.ogg', snare: 'snare.WAV' })
  expect(await library.sample('snare.WAV')).toEqual({ kind: 'encoded', bytes: await new Blob(['snare.WAV']).arrayBuffer() })
})

test('a licence that is not in UTF-8 is read as Windows wrote it', async () => {
  const licence = fileOf(new Blob([Uint8Array.from([0xa9, 0x20, 0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72])]), 'LICENSE.txt')
  expect(await (await programsIn([licence, fileOf(new Blob([]), 'kick.wav')]))[0].read()).toMatchObject({ licence: '© Müller' })
})

test('a folder gives its name, and its licence', async () => {
  const library = await (await programsIn([fileOf(new Blob(['Free to use']), 'My kit/LICENSE.txt'), fileOf(new Blob([]), 'My kit/kick.wav'), fileOf(new Blob([]), 'My kit/Snares/snare.wav')]))[0].read()
  expect(library).toMatchObject({ name: 'My kit', licence: 'Free to use' })
})

describe('how hard it was struck is in the name', () => {
  test('as a number that counts layers', async () => {
    expect(await soundsIn('SNARE-V01-Custom-6x13.wav', 'SNARE-V02-Custom-6x13.wav', 'SNARE-V10-Custom-6x13.wav')).toEqual([
      ['SNARE-Custom-6x13', 'SNARE-V01-Custom-6x13.wav 1-42', 'SNARE-V02-Custom-6x13.wav 43-85', 'SNARE-V10-Custom-6x13.wav 86-127'],
    ])
  })
  test('as a velocity', async () => {
    expect(await soundsIn('KickVel40.wav', 'KickVel80.wav', 'KickVel120.wav')).toEqual([['Kick', 'KickVel40.wav 1-40', 'KickVel80.wav 41-80', 'KickVel120.wav 81-127']])
  })
  test('as a word, and without one it is in the middle', async () => {
    expect(await soundsIn('Kick-Hard.wav', 'Kick-Softest.wav', 'Kick.wav')).toEqual([['Kick', 'Kick-Softest.wav 1-42', 'Kick.wav 43-85', 'Kick-Hard.wav 86-127']])
    expect(await soundsIn('snare_ff.wav', 'snare_p.wav')).toEqual([['snare', 'snare_p.wav 1-64', 'snare_ff.wav 65-127']])
  })
  test('in names that have nothing else, whose folder says what they are', async () => {
    expect(await soundsIn('Kick/v1.wav', 'Kick/v2.wav')).toEqual([['Kick', 'Kick/v1.wav 1-64', 'Kick/v2.wav 65-127']])
    expect((await soundsIn('v1.wav')).map(([name]) => name)).toEqual(['v1'])
  })
  test('soft layers are not made softer still by the square of the velocity', async () => {
    const [{ regions }] = (await read('Kick-Soft.wav', 'Kick-Hard.wav')).sounds
    expect(regions[0].loudness!(63.5)).toBe(0.5)
  })
})

test('recordings of the same are played in turn, in layers or without', async () => {
  expect(await soundsIn('hat_v1_rr1.wav', 'hat_v1_rr2.wav', 'hat_v2_rr1.wav')).toEqual([['hat', 'hat_v1_rr1.wav 1-64 0/2', 'hat_v1_rr2.wav 1-64 1/2', 'hat_v2_rr1.wav 65-127']])
  expect(await soundsIn('hat_v1_r2.wav', 'hat_v1_r1.wav')).toEqual([['hat', 'hat_v1_r1.wav 1-127 0/2', 'hat_v1_r2.wav 1-127 1/2']])
  expect(await soundsIn('snare v1 (1).wav', 'snare v1 (2).wav', 'snare v2 (1).wav')).toEqual([['snare', 'snare v1 (1).wav 1-64 0/2', 'snare v1 (2).wav 1-64 1/2', 'snare v2 (1).wav 65-127']])
  expect(await soundsIn('Crash Take 1.wav', 'Crash Take 2.wav')).toEqual([['Crash', 'Crash Take 1.wav 1-127 0/2', 'Crash Take 2.wav 1-127 1/2']])
})

test('a number alone says nothing: each file is a sound, and the first is chosen', async () => {
  expect((await soundsIn('chh1.wav', 'chh2.wav', 'chh10.wav')).map(([name]) => name)).toEqual(['chh1', 'chh2', 'chh10'])
  expect(await drumsIn('chh2.wav', 'chh10.wav', 'chh1.wav')).toEqual({ hihat: 'chh1' })
})

test('words and numbers that no other file has are part of the name', async () => {
  expect(await drumsIn('High tom.wav', 'Medium tom.wav', 'Low tom.wav')).toEqual({ tomHigh: 'High tom', tomMid: 'Medium tom', tomFloor: 'Low tom' })
  expect(await soundsIn('R1 tom.wav', 'V8 kick.wav')).toEqual([['R1 tom', 'R1 tom.wav'], ['kick', 'V8 kick.wav']])
})

test('the same drum in two folders keeps its folder in the name', async () => {
  expect((await soundsIn('Dry/kick.wav', 'Room/kick.wav')).map(([name]) => name)).toEqual(['Dry/kick', 'Room/kick'])
})

test('a name that is too long to be one is not searched for marks, and what it says is taken from its beginning (rule I4)', async () => {
  const long = 'x'.repeat(200)
  expect(await soundsIn(`${long}_v1.wav`, `${long}_v2.wav`)).toEqual([[`${long}_v1`, `${long}_v1.wav`], [`${long}_v2`, `${long}_v2.wav`]])
  expect(await drumsIn(`kick ${long}.wav`, `${long} snare.wav`)).toEqual({ kick: `kick ${long}` })
})

// Each is a run of what one of the patterns for names goes through. Without a limit some of these take a minute.
test.each(['.', ' ', '1', 'a', 'aB', '(', 'v1_', 'a/'])('20,000 long names of nothing but "%s" are refused at once (rule I4)', async (run) => {
  const files = Array.from({ length: 20_000 }, (_, index) => ({ name: `${index}${run.repeat(900 / run.length)}x_v1.wav`, size: 1, read: async () => new ArrayBuffer(1) }))
  expect(await refusal(programsIn(files))).toMatch(/more than 2,000 sounds/)
})

test('a collection of thousands of sounds is refused with what to do instead (rule I4)', async () => {
  const many = Array.from({ length: 2001 }, (_, index) => `kits/${index}/kick.wav`)
  expect(await refusal(read(...many))).toBe('There are more than 2,000 sounds in it. Choose a folder with fewer of them.')
})
