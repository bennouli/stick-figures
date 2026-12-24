import { afterEach, describe, expect, test, vi } from 'vitest'
import { gzipped, tarOf } from '@/test/tar'
import { refusal } from '@/test/zip'
import { fileOf, type LibraryFile } from '../../archive/files'
import { openFiles } from '../../archive/open'
import { hydrogen } from '../hydrogen'
import type { Library, LibrarySound, Region } from '../library'
import { guess } from '../match'
import { programsIn } from '../readers'

type Fields = Record<string, string | number | boolean>
const fields = (values: Fields) => Object.entries(values).map(([name, value]) => `<${name}>${value}</${name}>`).join('')
const layer = (filename: string, min = 0, max = 1, more: Fields = {}) => `<layer>${fields({ filename, min, max, ...more })}</layer>`
const instrument = (name: string, content: string, more: Fields = {}) => `<instrument>${fields({ id: 0, name, ...more })}${content}</instrument>`
const kitOf = (...instruments: string[]) => `<drumkit_info><name>My kit</name><license>CC0</license><author>Somebody</author><instrumentList>${instruments.join('')}</instrumentList></drumkit_info>`

const filesOf = (xml: string, ...samples: string[]): LibraryFile[] => [
  fileOf(new Blob([xml]), 'Kit/drumkit.xml'),
  ...(samples.length > 0 ? samples : [...xml.matchAll(/<filename>([^<]*)/g)].map(([, name]) => name)).map((name) => fileOf(new Blob([name]), `Kit/${name}`)),
]
async function read(xml: string, ...samples: string[]): Promise<Library> {
  const [program] = await programsIn(filesOf(xml, ...samples), [hydrogen])
  return program.read()
}
const soundIn = async (content: string, more?: Fields): Promise<LibrarySound> => (await read(kitOf(instrument('Snare', content, more)))).sounds[0]
const heard = ({ regions }: LibrarySound) => regions.map(({ sample, velocities, turn }) => [sample.replace('Kit/', ''), ...velocities!, ...(turn ? [`${turn.at}/${turn.of}`] : [])])
/** How loud a region is on each side of a mono sample at a velocity, as the mix has it. */
const sidesOf = ({ level = 0, pan = 0, loudness }: Region, velocity = 127) => {
  const angle = ((pan + 1) * Math.PI) / 4
  return [Math.cos(angle), Math.sin(angle)].map((side) => Number((side * Math.SQRT2 * 10 ** (level / 20) * loudness!(velocity)).toFixed(4)))
}

afterEach(() => vi.unstubAllGlobals())

test('a kit as Hydrogen writes it, a packed tar, gives its sounds with their files and its licence (rule I2)', async () => {
  const xml = kitOf(instrument('Kick', layer('kick.wav'), { midiOutNote: 36 }), instrument('Snare', layer('snare.wav'), { type: 'Snare Rimshot' }), instrument('Instrument 3', ''))
  const file = new File([await gzipped(tarOf([{ name: 'Kit/drumkit.xml', content: xml }, { name: 'Kit/kick.wav', content: 'boom' }, { name: 'Kit/snare.wav' }]))], 'kit.h2drumkit')
  const [program, ...others] = await programsIn((await openFiles([file])).files)
  expect(others).toEqual([])
  const library = await program.read()
  expect(library).toMatchObject({ name: 'My kit', licence: 'CC0\nSomebody' })
  expect(library.sounds).toMatchObject([
    { name: 'Kick', note: 36, otherNames: ['kick.wav'] },
    { name: 'Snare', type: 'Snare Rimshot' },
  ])
  expect(await library.sample('Kit/kick.wav')).toEqual({ kind: 'encoded', bytes: await new Blob(['boom']).arrayBuffer() })
  expect(guess(library).mapping).toEqual({ kick: '0', snareRim: '1' })
})

describe('the four layouts (rule I9)', () => {
  test('a single file without layers', async () => {
    expect(heard(await soundIn(fields({ filename: 'snare.wav' })))).toEqual([['snare.wav', 1, 127]])
  })
  test('layers of the instrument', async () => {
    expect(heard(await soundIn(layer('hard.wav', 0.5, 1) + layer('soft.wav', 0, 0.5)))).toEqual([['soft.wav', 1, 63], ['hard.wav', 64, 127]])
  })
  test('components with the volumes in a list of the kit, which sound together', async () => {
    const component = (id: number, file: string) => `<instrumentComponent>${fields({ component_id: id, gain: 0.5 })}${layer(file)}</instrumentComponent>`
    const list = `<componentList><drumkitComponent>${fields({ id: 7, name: 'Room', volume: 0.5 })}</drumkitComponent></componentList>`
    const xml = kitOf(instrument('Snare', component(0, 'close.wav') + component(7, 'room.wav'))).replace('<instrumentList>', `${list}<instrumentList>`)
    const { regions } = (await read(xml)).sounds[0]
    expect(regions.map((region) => [region.sample, sidesOf(region)[0]])).toEqual([['Kit/close.wav', 0.5], ['Kit/room.wav', 0.25]])
  })
  test('format 2, with a namespace, names of components and what is muted in them', async () => {
    const component = (content: string, more: Fields = {}) => `<instrumentComponent>${fields({ name: 'Main', gain: 1, isMuted: false, ...more })}${content}</instrumentComponent>`
    const xml = kitOf(instrument('Snare', component(layer('soft.wav', 0, 0.5, { isMuted: false }) + layer('muted.wav', 0, 1, { isMuted: true }) + layer('hard.wav', 0.5, 1)) + component(layer('other.wav'), { isMuted: true }), { type: 'Snare' }))
    const library = await read(`<?xml version="1.0" encoding="UTF-8"?>\n<!-- A <!DOCTYPE in a comment is none. -->\n${xml.replace('<drumkit_info>', '<drumkit_info xmlns="http://www.hydrogen-music.org/drumkit"><formatVersion>2</formatVersion>')}`)
    expect(library.sounds.map(heard)).toEqual([[['soft.wav', 1, 63], ['hard.wav', 64, 127]]])
  })
})

describe('which layer plays (rule I9)', () => {
  test('the first of those that overlap, and the nearest where there is a hole', async () => {
    const sound = await soundIn(layer('hard.wav', 0.76, 1) + layer('mid.wav', 0.5, 0.78) + layer('soft.wav', 0, 0.3))
    expect(heard(sound)).toEqual([['soft.wav', 1, 50], ['mid.wav', 51, 96], ['hard.wav', 97, 127]])
  })
  test.each(['ROUND_ROBIN', 'RANDOM'])('%s: each in its turn', async (sampleSelectionAlgo) => {
    const sound = await soundIn(layer('a.wav') + layer('b.wav') + layer('hard.wav', 0.9, 1), { sampleSelectionAlgo })
    expect(heard(sound)).toEqual([
      ['a.wav', 1, 114, '0/2'], ['b.wav', 1, 114, '1/2'],
      ['a.wav', 115, 127, '0/3'], ['b.wav', 115, 127, '1/3'], ['hard.wav', 115, 127, '2/3'],
    ])
  })
})

describe('how it sounds (rule I7)', () => {
  test('all gains are multiplied, and the velocity counts as it is and not squared', async () => {
    const [region] = (await soundIn(layer('snare.wav', 0, 1, { gain: 0.5, pitch: -1.5 }), { volume: 0.8, gain: 0.5, pitchOffset: 1 })).regions
    expect(sidesOf(region)[0]).toBe(0.2)
    expect(sidesOf(region, 63.5)[0]).toBe(0.1)
    expect(region.cents).toBe(-50)
  })
  test('without its velocity a stroke is always as loud', async () => {
    expect(sidesOf((await soundIn(layer('snare.wav'), { applyVelocity: false })).regions[0], 1)[0]).toBe(1)
  })
  test.each<[string, Fields, number[]]>([
    ['the old way, a number for each side', { pan_L: 1, pan_R: 0.5 }, [1, 0.5]],
    ['both sides softer is the middle', { pan_L: 0.5, pan_R: 0.5 }, [1, 1]],
    ['one side alone', { pan_L: 0, pan_R: 1 }, [0, 1]],
    ['the new way', { pan: 0.25 }, [0.75, 1]],
    ['with a comma, as some versions write it', { pan_L: '1,0', pan_R: '0,5' }, [1, 0.5]],
  ])('pan makes one side softer: %s', async (_, pan, sides) => {
    expect(sidesOf((await soundIn(layer('snare.wav'), pan)).regions[0])).toEqual(sides)
  })
  test('an envelope that does something is kept', async () => {
    expect((await soundIn(layer('snare.wav'), { Attack: 0, Decay: 0, Sustain: 1, Release: 1000 })).regions[0].envelope).toBeUndefined()
    const { attack, decay, sustain } = (await soundIn(layer('snare.wav'), { Attack: 4410, Decay: 44100, Sustain: 0.1 })).regions[0].envelope!
    expect([attack, sustain]).toEqual([0.1, 0.1])
    expect(decay).toBeCloseTo(5)
  })
})

test('an instrument of a mute group stops the others in it and not itself', async () => {
  const xml = kitOf(...['Closed', 'Open', 'Pedal'].map((name) => instrument(name, layer(`${name}.wav`), { muteGroup: 1 })), instrument('Kick', layer('kick.wav'), { muteGroup: -1 }))
  const { sounds } = await read(xml)
  expect(sounds.map(({ chokeGroups, chokedBy }) => [chokeGroups, chokedBy])).toEqual([[[0], [1, 2]], [[1], [0, 2]], [[2], [0, 1]], [undefined, undefined]])
})

test('instruments that are muted or have no file are left out', async () => {
  const { sounds } = await read(kitOf(instrument('Kick', layer('kick.wav')), instrument('Muted', layer('muted.wav'), { isMuted: true }), instrument('Empty', layer(''))))
  expect(sounds.map(({ name }) => name)).toEqual(['Kick'])
})

test('names in which UTF-8 was encoded twice are put right, and their files found', async () => {
  const twice = 'maçaneta.wav'.replace('ç', 'Ã§')
  const library = await read(kitOf(instrument('MaÃ§aneta', layer(twice)), instrument('Kick', layer('KICK.wav'))), 'maçaneta.wav', 'kick.wav')
  expect(library.sounds.map(({ name, regions }) => [name, regions[0].sample])).toEqual([['Maçaneta', 'Kit/maçaneta.wav'], ['Kick', 'Kit/kick.wav']])
})

test('a licence of any length is cut, for it is stored with the set (rule I4)', async () => {
  const { licence } = await read(kitOf(instrument('Kick', layer('kick.wav'))).replace('CC0', 'free '.repeat(200_000)))
  expect(licence).toHaveLength(100_000)
})

test('several kits in one archive are several programs, and one that is broken does not hide the others (rule I2)', async () => {
  const files = ['A', 'B', 'C'].flatMap((name) => [
    fileOf(new Blob([name === 'B' ? '<drumkit_info>' : kitOf(instrument('Kick', layer('kick.wav'))).replace('My kit', name)]), `${name}/drumkit.xml`),
    fileOf(new Blob(['boom']), `${name}/kick.wav`),
  ])
  expect((await programsIn(files)).map(({ name }) => name)).toEqual(['A', 'C'])
})

describe('refuses what is not safe or not honest (rules I3 and I4)', () => {
  const kit = kitOf(instrument('Kick', layer('kick.wav')))
  test.each([
    ['a document type with entities', `<?xml version="1.0"?><!-- x --><!DOCTYPE drumkit_info [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]>${kit.replace('My kit', '&b;')}`, '“Kit/drumkit.xml” declares a document type, which is not read here.'],
    ['a document type from elsewhere', `<!DOCTYPE drumkit_info SYSTEM "https://example.org/kit.dtd">${kit}`, '“Kit/drumkit.xml” declares a document type, which is not read here.'],
    ['text that is no XML', '<drumkit_info><name>', '“Kit/drumkit.xml” is broken.'],
    ['another kind of XML', '<song/>', '“Kit/drumkit.xml” is broken.'],
    ['a kit without sounds', kitOf(), '“Kit/drumkit.xml” has no sounds.'],
    ['too many instruments', kitOf(...new Array<string>(1001).fill(instrument('Kick', ''))), '“Kit/drumkit.xml” is made of too many parts to be read here.'],
    ['too many layers', kitOf(...new Array<string>(3).fill(instrument('Kick', layer('kick.wav').repeat(7000)))), '“Kit/drumkit.xml” is made of too many parts to be read here.'],
    [
      'layers that take turns in more ways than there is room for',
      kitOf(instrument('Kick', Array.from({ length: 5000 }, (_, index) => layer('kick.wav', (index % 127) / 127, 1)).join(''), { sampleSelectionAlgo: 'RANDOM' })),
      '“Kit/drumkit.xml” is made of too many parts to be read here.',
    ],
  ])('%s', async (_, xml, sentence) => {
    const network = vi.fn()
    vi.stubGlobal('fetch', network)
    expect(await refusal(read(xml, 'kick.wav'))).toBe(sentence)
    expect(network).not.toHaveBeenCalled()
  }, 20_000)

  test('files that are not there, or that a name outside of the kit points to', async () => {
    expect(await refusal(read(kit, 'other.wav'))).toBe('The sound files of “Kit/drumkit.xml” are not in what you chose. Choose the whole kit, as one file or a folder.')
    const library = await read(kitOf(instrument('Kick', layer('kick.wav')), instrument('Snare', layer('../../snare.wav'))), 'kick.wav')
    expect(await refusal(library.sample(library.sounds[1].regions[0].sample))).toBe('“../../snare.wav” is not in the library.')
  })
})
