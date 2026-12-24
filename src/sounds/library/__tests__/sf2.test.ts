import { describe, expect, test } from 'vitest'
import { type Sf2, sf2Of, type Sf2Sample, type Sf2Zone } from '@/test/sf2'
import { refusal } from '@/test/zip'
import { fileOf, type LibraryFile, UnusableFile } from '../../archive/files'
import type { SampleData } from '../../model'
import type { Library } from '../library'
import { make } from '../make'
import { guess } from '../match'
import { programsIn } from '../readers'

const sample = (name: string, more: Partial<Sf2Sample> = {}): Sf2Sample => ({ name, frames: [1000, -2000, 3000, -4000], ...more })
/** A bank with one preset that has one instrument with these zones. */
const kitOf = (zones: Sf2Zone[], samples: Sf2Sample[], more: Partial<Sf2> = {}): Sf2 => ({
  presets: [{ name: 'Kit', zones: [{ plays: 'Drums' }] }],
  instruments: [{ name: 'Drums', zones }],
  samples,
  ...more,
})
const on = (note: number, plays: string, more: Partial<Sf2Zone> = {}): Sf2Zone => ({ plays, keys: [note, note], ...more })

const fileWith = (bytes: Uint8Array<ArrayBuffer>, name = 'kit.sf2') => fileOf(new Blob([bytes]), name)
const programsOf = (bank: Sf2) => programsIn([fileWith(sf2Of(bank))])
const read = async (bank: Sf2): Promise<Library> => (await programsOf(bank))[0].read()
/** The regions on a key of a kit with these zones. */
const regionsOn = async (note: number, zones: Sf2Zone[], samples: Sf2Sample[], more?: Partial<Sf2>) =>
  (await read(kitOf(zones, samples, more))).sounds.find((sound) => sound.note === note)?.regions ?? []
const regionOf = async (generators: Record<number, number>, more: Partial<Sf2Sample> = {}, note = 60) => (await regionsOn(note, [on(note, 'Snare', { generators })], [sample('Snare', more)]))[0]

describe('presets', () => {
  test('every preset of every bank can be chosen, the percussion bank first, then what looks like drums (rules I2, I9)', async () => {
    const programs = await programsOf({
      presets: [
        { name: 'Piano', bank: 0, program: 0, zones: [{ plays: 'Piano' }] },
        { name: 'Steel Drums', bank: 0, program: 114, zones: [{ plays: 'Piano' }] },
        { name: 'Rock', bank: 3, program: 9, zones: [{ plays: 'Drums' }] },
        { name: 'Jazz', bank: 128, program: 32, zones: [{ plays: 'Drums' }] },
        { name: 'Standard', bank: 128, program: 0, zones: [{ plays: 'Drums' }] },
      ],
      instruments: [
        { name: 'Piano', zones: [{ plays: 'C4' }] },
        { name: 'Drums', zones: [on(36, 'Kick'), on(38, 'Snare')] },
      ],
      samples: [sample('C4'), sample('Kick'), sample('Snare')],
    })
    expect(programs.map(({ name }) => name)).toEqual(['Standard', 'Jazz', 'Rock', 'Steel Drums', 'Piano'])
    expect((await programs[0].read()).name).toBe('Test bank: Standard')
  })

  test('presets of the same name are told apart, and one without a sound is left out (rule I2)', async () => {
    const programs = await programsOf({
      presets: [
        { name: 'Kit', program: 1, zones: [{ plays: 'Drums' }] },
        { name: 'Kit', program: 2, zones: [{ plays: 'Drums' }] },
        { name: 'Of the sound card', program: 3, zones: [{ plays: 'Card' }] },
      ],
      instruments: [
        { name: 'Drums', zones: [on(38, 'Snare')] },
        { name: 'Card', zones: [on(38, 'In ROM')] },
      ],
      samples: [sample('Snare'), sample('In ROM', { type: 0x8001 })],
    })
    expect(programs.map(({ name }) => name)).toEqual(['Kit (bank 0, program 1)', 'Kit (bank 0, program 2)'])
  })

  test('a kit on its own has the name of the bank, and its licence', async () => {
    const zones = [on(38, 'Snare')]
    const library = await read(kitOf(zones, [sample('Snare')], { info: { INAM: 'Old Kit', ICOP: 'Somebody', ICMT: 'CC BY 4.0' } }))
    expect(library).toMatchObject({ name: 'Old Kit', licence: 'Somebody\nCC BY 4.0' })
    expect((await read(kitOf(zones, [sample('Snare')], { info: {} }))).name).toBe('kit')
  })

  test('a bank beside other files of an archive is found, and only it is opened', async () => {
    const unopened: LibraryFile = { name: 'readme.txt', size: 5, read: () => Promise.reject(new Error('opened')) }
    const packed = fileWith(sf2Of(kitOf([on(38, 'Snare')], [sample('Snare')])), 'kits/One.SF2')
    delete packed.slice
    const [program] = await programsIn([unopened, packed])
    const library = await program.read()
    expect(await library.sample('Snare')).toEqual({ kind: 'pcm16', rate: 44100, channels: 1, samples: new Int16Array([1000, -2000, 3000, -4000]) })
  })
})

describe('keys', () => {
  test('one key is one sound, from all the zones that hold it', async () => {
    const { sounds } = await read(
      kitOf(
        [on(36, 'Kick'), { plays: 'Tom', keys: [41, 43] }, on(36, 'Click')],
        [sample('Kick'), sample('Tom', { rootKey: 41 }), sample('Click')],
      ),
    )
    expect(sounds.map(({ id, note, name }) => [id, note, name])).toEqual([
      ['36', 36, 'Kick (note 36)'],
      ['41', 41, 'Tom (note 41)'],
      ['42', 42, 'Tom (note 42)'],
      ['43', 43, 'Tom (note 43)'],
    ])
    expect(sounds[0].regions.map(({ sample: key }) => key)).toEqual(['Kick', 'Click'])
    expect(sounds.slice(1).map(({ regions }) => regions[0].cents)).toEqual([0, 100, 200])
  })

  test('the ranges of a preset and its instrument are intersected, for keys and velocities', async () => {
    const zones: Sf2Zone[] = [
      { plays: 'Snare', keys: [30, 40], velocities: [0, 90] },
      { plays: 'Snare', keys: [30, 40], velocities: [100, 127] },
    ]
    const { sounds } = await read(
      kitOf(zones, [sample('Snare')], { presets: [{ name: 'Kit', zones: [{ plays: 'Drums', keys: [38, 50], velocities: [0, 95] }] }] }),
    )
    expect(sounds.map(({ note }) => note)).toEqual([38, 39, 40])
    expect(sounds[0].regions.map(({ velocities }) => velocities)).toEqual([[1, 90]])
  })

  test('a class of an instrument stops its other sounds (rule S3)', async () => {
    const { sounds } = await read(kitOf([on(42, 'Closed', { generators: { 57: 1 } }), on(46, 'Open', { generators: { 57: 1 } }), on(38, 'Snare')], [sample('Closed'), sample('Open'), sample('Snare')]))
    expect(sounds.map(({ note, chokeGroups, chokedBy }) => [note, chokeGroups, chokedBy])).toEqual([
      [38, undefined, undefined],
      [42, [1], [1]],
      [46, [1], [1]],
    ])
  })

  test.each([
    [['2-KdrumL_L', '2-KdrumL_R', '14-KdrumL_L'], 'KdrumL'],
    [['Std Snr 1(L)', 'Std Snr 1(R)'], 'Std Snr 1'],
    [['Tom 1 v12', 'Tom 1 v127'], 'Tom 1'],
    [['13-Tom_L', '13-Tom_R'], '13 Tom'],
    [['SNARE-V07'], 'SNARE'],
  ])('%j are called %s', async (names, name) => {
    const samples = names.map((each) => sample(each, { type: /R\)?$/.test(each) ? 2 : /L\)?$/.test(each) ? 4 : 1 }))
    const { sounds } = await read(kitOf(names.map((each) => on(38, each)), samples))
    expect(sounds[0].name).toBe(`${name} (note 38)`)
  })

  test('a sample whose name says nothing leaves it to the instrument', async () => {
    const { sounds } = await read(kitOf([on(38, 'rec 0017')], [sample('rec 0017')], { instruments: [{ name: 'Snare', zones: [on(38, 'rec 0017')] }], presets: [{ name: 'Kit', zones: [{ plays: 'Snare' }] }] }))
    expect(sounds[0]).toMatchObject({ name: 'Snare (note 38)', otherNames: ['rec 0017'] })
  })
})

describe('generators', () => {
  test('a global zone holds for the zones after it unless they say otherwise (rule I9)', async () => {
    const zones = [{ generators: { 48: 100, 51: 1 } }, on(38, 'One'), on(38, 'Two', { generators: { 51: 2 } })]
    const regions = await regionsOn(38, zones, [sample('One', { rootKey: 38 }), sample('Two', { rootKey: 38 })])
    expect(regions.map(({ level, cents }) => [level, cents])).toEqual([[-4, 100], [-4, 200]])
  })

  test('a preset adds to its instrument, but for what only an instrument can say (rule I9)', async () => {
    const inPreset: Sf2Zone[] = [{ generators: { 48: 50 } }, { plays: 'Drums', generators: { 52: 10, 17: -100, 57: 3, 58: 20, 0: 2 } }]
    const presets = [{ name: 'Kit', zones: inPreset }]
    const zones = [on(38, 'Snare', { generators: { 48: 100, 52: 5, 17: 350 } })]
    const { sounds } = await read(kitOf(zones, [sample('Snare', { rootKey: 38 })], { presets }))
    expect(sounds[0].regions[0]).toMatchObject({ level: -6, cents: 15, pan: 0.5, offset: 0 })
    expect(sounds[0].chokeGroups).toBeUndefined()
  })

  test('the attenuation has the factor of the sound cards, and is never a gain', async () => {
    expect((await regionOf({ 48: 100 })).level).toBe(-4)
    expect((await regionOf({ 48: -200 })).level).toBeCloseTo(0)
  })

  test('a fixed velocity makes every stroke as loud', async () => {
    const { loudness } = await regionOf({ 47: 127 })
    expect([1, 60, 127].map(loudness!)).toEqual([1, 1, 1])
    expect((await regionOf({})).loudness).toBeUndefined()
  })

  test('the pitch comes from the key, the root key, the tuning and its scale', async () => {
    expect((await regionOf({}, { rootKey: 58, correction: -7 })).cents).toBe(193)
    expect((await regionOf({ 58: 59 }, { rootKey: 58 })).cents).toBe(100)
    expect((await regionOf({ 56: 0, 51: -1, 52: 25 }, { rootKey: 40 })).cents).toBe(-75)
    expect((await regionOf({ 46: 64 }, {}, 38)).cents).toBe(400)
    // 255 is for a sound without a pitch.
    expect((await regionOf({}, { rootKey: 255 }, 61)).cents).toBe(100)
  })

  test('what would be played more than 4 octaves up is left out, since it takes long to mix (rule I4)', async () => {
    expect(await regionOf({ 51: 48 }, { rate: 48000 })).toBeDefined()
    expect(await regionOf({ 51: 49 }, { rate: 48000 })).toBeUndefined()
  })

  test('the two sides of a stereo pair are panned by their zones, or else by the samples (rule I9)', async () => {
    const pair = [sample('Snare(L)', { type: 4, link: 'Snare(R)' }), sample('Snare(R)', { type: 2, link: 'Snare(L)' })]
    const pans = async (left: Sf2Zone, right: Sf2Zone) => (await regionsOn(38, [left, right], pair)).map(({ pan }) => pan)
    expect(await pans(on(38, 'Snare(L)', { generators: { 17: -500 } }), on(38, 'Snare(R)', { generators: { 17: 250 } }))).toEqual([-1, 0.5])
    expect(await pans(on(38, 'Snare(L)'), on(38, 'Snare(R)'))).toEqual([-1, 1])
    // Alone it is a mono sound.
    expect((await regionsOn(38, [on(38, 'Snare(L)')], pair)).map(({ pan }) => pan)).toEqual([0])
    // A link to a sample that is no other side is a mistake in the file.
    const wrong = [sample('Kick'), sample('Snare(L)', { type: 4, link: 'Kick' })]
    expect((await regionsOn(38, [on(38, 'Kick'), on(38, 'Snare(L)')], wrong)).map(({ pan }) => pan)).toEqual([0, 0])
  })

  test('offsets move the start, the end and the loop, and stay within the sample', async () => {
    const frames = Array.from({ length: 100 }, () => 100)
    const falling = { 54: 1, 37: 1000, 36: 0 }
    expect(await regionOf({ ...falling, 0: 10, 1: -20, 2: 1, 3: -1 }, { frames, loop: [40, 60] })).toMatchObject({ offset: 10, end: 80, loop: { from: 41, end: 59 } })
    expect(await regionOf({ 0: -10, 1: 5 }, { frames })).toMatchObject({ offset: 0, end: 100 })
    expect(await regionOf({ 4: 1 }, { frames })).toBeUndefined()
  })

  test('the envelope is in seconds, and is left out where the sound is played as it is', async () => {
    expect((await regionOf({})).envelope).toBeUndefined()
    expect((await regionOf({ 33: -1200, 34: 0, 35: 1200, 36: 1200, 37: 200 })).envelope).toEqual({ delay: 0.5, attack: 1, hold: 2, decay: 2, sustain: 0.1 })
    // Hold and decay get shorter up the keyboard.
    expect((await regionOf({ 35: 0, 36: 0, 37: 1000, 39: 100, 40: 100 }, {}, 72)).envelope).toMatchObject({ hold: 0.5, decay: 0.5, sustain: 0 })
  })

  test('a loop is kept only under an envelope that falls to silence', async () => {
    const looped = { frames: Array.from({ length: 100 }, () => 100), loop: [40, 60] as [number, number] }
    expect((await regionOf({ 54: 1, 36: 0, 37: 1000 }, looped)).loop).toEqual({ from: 40, end: 60 })
    expect((await regionOf({ 54: 1 }, looped)).loop).toBeUndefined()
    expect((await regionOf({ 54: 0, 36: 0, 37: 1000 }, looped)).loop).toBeUndefined()
  })
})

describe('files that are not as they should be (rule I4)', () => {
  const bank = kitOf([on(36, 'Kick'), on(38, 'Snare')], [sample('Kick'), sample('Snare')])
  /** Reads all there is to read. */
  const readAll = async (bytes: Uint8Array<ArrayBuffer>) => {
    for (const program of await programsIn([fileWith(bytes)])) {
      const library = await program.read()
      for (const { regions } of library.sounds) for (const region of regions) await library.sample(region.sample)
    }
  }
  const failure = async (bytes: Uint8Array<ArrayBuffer>) => readAll(bytes).then(() => null, (reason: unknown) => reason)

  test('compressed samples are refused with a sentence that says so', async () => {
    const sentence = '“kit.sf2” is an SF3 file. Its sounds are compressed, and only SF2 files can be read here.'
    expect(await refusal(programsOf({ ...bank, version: 3 }))).toBe(sentence)
    expect(await refusal(programsOf(kitOf([on(38, 'Snare')], [sample('Snare', { type: 0x11 })])))).toBe(sentence)
  })

  test('one that is broken or compressed does not hide the others, and alone it says what is wrong', async () => {
    const good = fileWith(sf2Of(bank), 'good.sf2')
    const packed = fileWith(sf2Of({ ...bank, version: 3 }), 'compressed.sf2')
    const cut = fileWith(sf2Of(bank).slice(0, 200), 'cut.sf2')
    expect((await programsIn([packed, cut, good])).map(({ name }) => name)).toEqual((await programsIn([good])).map(({ name }) => name))
    expect(await refusal(programsIn([packed, cut]))).toMatch(/^“compressed.sf2” is an SF3 file/)
    // One that cannot even be unpacked.
    const { slice: _slice, ...gone } = { ...good, name: 'gone.sf2', read: () => Promise.reject(new UnusableFile('“gone.sf2” is broken.')) }
    expect(await programsIn([gone, good])).toHaveLength(1)
    expect(await refusal(programsIn([gone, packed]))).toBe('“gone.sf2” is broken.')
  })

  test('a file that is cut off anywhere is refused with a sentence', async () => {
    const whole = sf2Of(bank)
    for (let length = 12; length < whole.length; length++) expect(await failure(whole.slice(0, length)), `${length} bytes`).toBeInstanceOf(UnusableFile)
  })

  test('a wrong number anywhere never ends in anything but a sentence', async () => {
    const whole = sf2Of(bank)
    for (let at = 12; at < whole.length; at++) {
      for (const value of [0, 0x7f, 0xff]) {
        const wrong = whole.slice()
        wrong[at] = value
        const reason = await failure(wrong)
        if (reason !== null) expect(reason, `${value} at ${at}`).toBeInstanceOf(UnusableFile)
      }
    }
  })

  test('a sample that lies outside of the file is one that cannot be read, and the others can', async () => {
    const library = await read(kitOf([on(36, 'Kick'), on(38, 'Snare')], [sample('Kick', { says: { end: 1e6 } }), sample('Snare')]))
    expect(await refusal(library.sample('Kick'))).toBe('“kit.sf2” is broken, or a part of it is missing.')
    expect(await library.sample('Snare')).toMatchObject({ rate: 44100 })
    const odd = await read(kitOf([on(38, 'Snare')], [sample('Snare', { rate: 4e9 })]))
    expect(await refusal(odd.sample('Snare'))).toBe('The sample “Snare” is broken.')
  })

  describe('that would take ages are refused at once', () => {
    const many = <T>(count: number, make: (index: number) => T) => Array.from({ length: count }, (_, index) => make(index))
    /** Fails when it takes longer than a page may stand still. Without its limits each of these takes many seconds, or never ends. */
    const quickly = async <T>(work: () => Promise<T>): Promise<T> => {
      const start = performance.now()
      const result = await work()
      expect(performance.now() - start).toBeLessThan(1000)
      return result
    }
    const tooMany = '“Kit” is made of too many parts to be read here.'

    test.each<[string, Sf2Zone]>([
      ['all sound together', { plays: 'Snare', keys: [38, 38] }],
      ['are for no key at all', { plays: 'Snare', keys: [90, 10] }],
      ['play a sample that is not in the file', { plays: 'In ROM', keys: [38, 38] }],
      ['are for no velocity', { plays: 'Snare', keys: [38, 38], velocities: [90, 10] }],
    ])('thousands of zones that point at one instrument whose thousands of zones %s', async (_, zone) => {
      const zones = [on(36, 'Kick'), ...many(8000, () => zone)]
      const bank = kitOf(zones, [sample('Kick'), sample('Snare'), sample('In ROM', { type: 0x8001 })], { presets: [{ name: 'Kit', zones: many(8000, () => ({ plays: 'Drums' })) }] })
      const [program] = await programsOf(bank)
      expect(await quickly(() => refusal(program.read()))).toBe(tooMany)
    })

    test('regions that sound together, each of which would be mixed', async () => {
      const zones = (count: number) => many(count, () => on(38, 'Snare'))
      expect((await regionsOn(38, zones(32), [sample('Snare')])).length).toBe(32)
      expect(await refusal(read(kitOf(zones(33), [sample('Snare')])))).toBe(tooMany)
    })

    test('presets that all point at one large instrument are listed quickly', async () => {
      const bank = kitOf(many(8000, () => on(38, 'Snare')), [sample('Snare')], { presets: many(8000, () => ({ name: 'Kit', zones: [{ plays: 'Drums' }] })) })
      const file = fileWith(sf2Of(bank))
      expect(await quickly(() => programsIn([file]))).toHaveLength(8000)
    })

    test('samples with names made to be mistaken for each other are told apart quickly', async () => {
      const names = many(12_000, (index) => (index < 6000 ? `S (${index + 2})` : 'S'))
      const zones = names.map((_, index): Sf2Zone => ({ plays: 'S', keys: [index % 128, index % 128], velocities: [1 + (index % 127), 1 + (index % 127)], generators: { 53: index } }))
      const [program] = await programsOf(kitOf(zones, names.map((name) => sample(name, { frames: [1], rootKey: 100 }))))
      const { sounds } = await quickly(() => program.read())
      expect(new Set(sounds.flatMap(({ regions }) => regions.map((region) => region.sample))).size).toBe(12_000)
    })

    test('more SF2 files than a library has, or more in them than memory, before any is opened', async () => {
      const packed = (size: number) => (_: unknown, index = 0): LibraryFile => ({ name: `${index}.sf2`, size, read: () => Promise.reject(new Error('opened')) })
      expect(await refusal(programsIn(many(51, packed(100))))).toBe('The library has more than 50 SF2 files.')
      expect(await refusal(programsIn(many(2, packed(300_000_000))))).toBe('The file is larger than 500 MB.')
    })

    test('chunks without end', async () => {
      const whole = sf2Of(bank)
      const empty = new Uint8Array(8 * 5000).fill(0x20)
      for (let at = 0; at < empty.length; at += 8) empty.fill(0, at + 4, at + 8)
      const file = new Uint8Array([...whole.slice(0, 12), ...empty, ...whole.slice(12)])
      new DataView(file.buffer).setUint32(4, file.length - 8, true)
      const { slice, ...rest } = fileWith(file)
      let slices = 0
      const counted: LibraryFile = { ...rest, slice: (from, to) => (slices++, slice!(from, to)) }
      expect(await refusal(programsIn([counted]))).toMatch(/is broken/)
      expect(slices).toBeLessThan(200)
    })
  })

  test('a bank without a sound says so', async () => {
    expect(await refusal(programsOf(kitOf([on(38, 'Snare')], [sample('Snare', { type: 0x8001 })])))).toBe('There are no sounds in “kit.sf2”.')
  })
})

test('a bank that lies open is never read whole, and no sample before it is asked for', async () => {
  const bytes = sf2Of(kitOf([on(36, 'Kick'), on(38, 'Snare', { generators: { 58: 38 } })], [sample('Kick', { frames: Array(5000).fill(9) }), sample('Snare', { frames: Array(5000).fill(7) })]))
  const file = fileWith(bytes)
  const asked: [number, number][] = []
  const watched: LibraryFile = {
    ...file,
    read: () => Promise.reject(new Error('read whole')),
    slice: (from, to) => {
      asked.push([from, to])
      return file.slice!(from, to)
    },
  }
  const library = await (await programsIn([watched]))[0].read()
  expect(asked.reduce((sum, [from, to]) => sum + to - from, 0)).toBeLessThan(2000)
  asked.length = 0
  const { samples } = (await library.sample('Snare')) as Extract<SampleData, { kind: 'pcm16' }>
  expect([samples.length, new Set(samples)]).toEqual([5000, new Set([7])])
  expect(asked.map(([from, to]) => to - from)).toEqual([10_000])
})

test('of a long sample only what can be heard is read', async () => {
  const library = await read(kitOf([on(60, 'Crash', { generators: { 0: 100 } })], [sample('Crash', { frames: Array(3000).fill(1), rate: 100 })]))
  // 10 seconds, one more to fade out in, and what is skipped at the start.
  expect(await library.sample('Crash')).toMatchObject({ samples: { length: 1200 } })
})

test('a bank becomes a sound set without anything to decode', async () => {
  const pair = (name: string) => [sample(`${name}(L)`, { type: 4, link: `${name}(R)` }), sample(`${name}(R)`, { type: 2, link: `${name}(L)`, frames: [500, 500] })]
  const stereo = (note: number, name: string, generators = {}) => ['L', 'R'].map((side) => on(note, `${name}(${side})`, { generators: { 58: note, 17: side === 'L' ? -500 : 500, ...generators } }))
  const library = await read(
    kitOf([...stereo(36, 'Kick'), ...stereo(38, 'Snare'), ...stereo(42, 'HH Closed', { 57: 1 }), ...stereo(46, 'HH Open', { 57: 1 })], ['Kick', 'Snare', 'HH Closed', 'HH Open'].flatMap(pair)),
  )
  const { mapping } = guess(library)
  expect(mapping).toEqual({ kick: '36', snare: '38', hihat: '42', hihatOpen: '46' })
  const kept = new Map<string, SampleData>()
  const { set, unreadable } = await make(library, mapping, { decode: () => Promise.reject(new Error('decoded')), keep: async (key, data) => void kept.set(key, data) })
  expect(unreadable).toEqual([])
  expect(kept.get('snare-1-1')).toMatchObject({ rate: 44100, channels: 2 })
  expect(set.drums.hihatOpen?.chokedBy).toContain(set.drums.hihat?.chokeGroup)
})
