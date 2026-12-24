/** Reads SF2 files, which are also called SoundFonts. Their modulators and filters are left out. */

import { checkSize, type LibraryFile, quoted, startOf, UnusableFile } from '../archive/files'
import { bySquare, type Envelope, type Library, type LibrarySound, type Region } from './library'
import { LONGEST } from './mix'
import { pausing } from './pausing'
import type { LibraryReader, Program } from './readers'
import { isSoundFont, type Preset, readSoundFont, type SampleHeader, type SoundFont, type Zone } from './sf2File'
import { meaningOf } from './words'

export const sf2: LibraryReader = {
  canRead: async (files, signal) => (await soundFontsIn(files, signal)).length > 0,

  async programs(files, signal) {
    const found: { font: SoundFont; presets: Preset[] }[] = []
    let problem: UnusableFile | undefined
    const pause = pausing(signal)
    for (const file of await soundFontsIn(files, signal)) {
      await pause()
      try {
        const font = await readSoundFont(file)
        const presets = presetsOf(font)
        if (presets.length > 0) found.push({ font, presets })
        else problem ??= new UnusableFile(`There are no sounds in ${quoted(file.name)}.`)
      } catch (reason) {
        if (!(reason instanceof UnusableFile)) throw reason
        problem ??= reason
      }
    }
    // One that is broken does not hide the others.
    if (found.length === 0 && problem) throw problem
    return found.flatMap(({ font, presets }) => {
      const names = namesOfPresets(presets)
      return presets.map((preset, index): Program => {
        const inFont = `${font.name}: ${names[index]}`
        return { name: found.length > 1 ? inFont : names[index], read: async () => libraryOf(font, preset, presets.length > 1 ? inFont : font.name) }
      })
    })
  },
}

/** How many SF2 files an archive or a folder may have. */
const MOST_FONTS = 50

/** An archive or a folder can have one among other files. Those are not opened only to look: they can be thousands. */
async function soundFontsIn(files: LibraryFile[], signal?: AbortSignal): Promise<LibraryFile[]> {
  const named = files.length > 1 ? files.filter(({ name }) => /\.sf[23]$/i.test(name)) : files
  if (named.length > MOST_FONTS) throw new UnusableFile(`The library has more than ${MOST_FONTS} SF2 files.`)
  // A packed one is unpacked whole, and stays in memory. Small archives can have large files.
  checkSize(named.reduce((sum, file) => sum + (file.slice ? 0 : file.size), 0))
  const found: LibraryFile[] = []
  for (const file of named.map(unpackedOnce)) {
    signal?.throwIfAborted()
    if (await seemsSoundFont(file)) found.push(file)
  }
  return found
}

/** One that cannot be read counts as well. What is wrong with it is said when it is read. */
async function seemsSoundFont(file: LibraryFile): Promise<boolean> {
  try {
    return isSoundFont(await startOf(file, 12))
  } catch (reason) {
    if (reason instanceof UnusableFile) return true
    throw reason
  }
}

/** The packed files that were asked for, each as one that lies open. */
const opened = new WeakMap<LibraryFile, LibraryFile>()

/** One that is packed can only be read whole. It is unpacked once, and stays in memory as long as the library is in use. */
function unpackedOnce(file: LibraryFile): LibraryFile {
  if (file.slice) return file
  let whole: Promise<ArrayBuffer> | undefined
  const known = opened.get(file) ?? { ...file, slice: async (from, to) => (await (whole ??= file.read())).slice(from, to) }
  opened.set(file, known)
  return known
}

/** The bank that MIDI has for percussion. */
const PERCUSSION = 128

/**
 * The presets that have a sound, drums first (rule I2). Banks of a whole orchestra have their drums in the bank for
 * percussion. A bank of nothing but drums mostly has them somewhere else, and they are known by their sounds or their name.
 */
function presetsOf(font: SoundFont): Preset[] {
  const heardIn = font.instruments.map((instrument) => {
    const samples = instrument.zones().flatMap(({ plays }) => font.samples[plays] ?? []).filter(isHere)
    const drums = new Set([instrument.name, ...new Set(samples.map(({ name }) => name))].map((name) => meaningOf(name)?.drum))
    return { isHeard: samples.length > 0, drums }
  })
  const ranked = font.presets.flatMap((preset) => {
    const instruments = preset.zones().flatMap(({ plays }) => heardIn[plays] ?? [])
    if (!instruments.some(({ isHeard }) => isHeard)) return []
    const has = (drum: 'kick' | 'snare') => instruments.some(({ drums }) => drums.has(drum))
    const rank = preset.bank === PERCUSSION ? 0 : has('kick') && has('snare') ? 1 : /drum|kit\b|percussion/i.test(preset.name) ? 2 : 3
    return [{ preset, rank }]
  })
  return ranked.sort((a, b) => a.rank - b.rank || a.preset.bank - b.preset.bank || a.preset.program - b.preset.program).map(({ preset }) => preset)
}

const isHere = ({ isElsewhere, start, end }: SampleHeader) => !isElsewhere && start < end

/** What the user chooses by. Two presets can have the same name, or none. */
function namesOfPresets(presets: Preset[]): string[] {
  const counts = new Map<string, number>()
  for (const { name } of presets) counts.set(name, (counts.get(name) ?? 0) + 1)
  return presets.map(({ name, bank, program }) => (name && counts.get(name) === 1 ? name : `${name || 'Preset'} (bank ${bank}, program ${program})`))
}

/**
 * How many regions a preset may come to. Every pair of its zones and an instrument's counts, also one that plays nothing,
 * and once for each key. Large pianos have some thousands.
 */
const MOST_REGIONS = 200_000
/** How many regions may sound at once. Each is mixed, and that takes time. Two instruments in stereo are 4. */
const MOST_AT_ONCE = 32
/** How many frames of one sample are read. At 44.1 kHz it is 7 minutes. */
const MOST_FRAMES = 20_000_000
/** How many frames may be played in a second. This is 4 octaves up at 48 kHz: what is faster is a mistake, and takes long to mix. */
const FASTEST = 768_000

function libraryOf(font: SoundFont, preset: Preset, name: string): Library {
  const keys = new Map<number, { regions: Region[]; samples: Set<number>; instruments: Set<string>; groups: Set<number>; atVelocity: number[] }>()
  const samples = new Map<string, SampleInUse>()
  const nameFor = namesApart()
  const sampleKeys = new Map<number, string>()
  let tried = 0
  const tooMany = () => new UnusableFile(`${quoted(preset.name)} is made of too many parts to be read here.`)

  for (const presetZone of preset.zones()) {
    if (++tried > MOST_REGIONS) throw tooMany()
    const instrument = font.instruments[presetZone.plays]
    if (!instrument) continue
    const zones = instrument.zones()
    const unpanned = new Set(zones.filter(({ generators }) => !generators.has(Generator.pan)).map(({ plays }) => plays))
    for (const zone of zones) {
      const sample = font.samples[zone.plays]
      const [lowest, highest] = overlap(presetZone, zone, Generator.keyRange)
      tried += 1 + Math.max(0, highest - lowest)
      if (tried > MOST_REGIONS) throw tooMany()
      if (!sample || !isHere(sample)) continue

      const key = sampleKeys.get(zone.plays) ?? nameFor(sample.name || `Sample ${zone.plays + 1}`)
      sampleKeys.set(zone.plays, key)
      const inUse = samples.get(key) ?? { header: sample, frames: 0 }
      samples.set(key, inUse)
      // Without a pan of their own, the two sides of a stereo pair are where the sample says.
      const otherSide = font.samples[sample.link]?.side
      const isPair = sample.side && otherSide && sample.side !== otherSide && [zone.plays, sample.link].every((index) => unpanned.has(index))
      const side = isPair && !presetZone.generators.has(Generator.pan) ? { pan: sample.side === 'left' ? -1 : 1 } : {}

      for (let note = lowest; note <= highest; note++) {
        const region = regionOf(presetZone, zone, sample, note)
        if (!region) continue
        inUse.frames = Math.max(inUse.frames, framesHeard(region, sample))
        const at = keys.get(note) ?? { regions: [], samples: new Set(), instruments: new Set(), groups: new Set(), atVelocity: [] }
        keys.set(note, at)
        const [softest, hardest] = region.velocities
        for (let velocity = softest; velocity <= hardest; velocity++) {
          at.atVelocity[velocity] = (at.atVelocity[velocity] ?? 0) + 1
          if (at.atVelocity[velocity] > MOST_AT_ONCE) throw tooMany()
        }
        at.regions.push({ sample: key, ...region, ...side })
        at.samples.add(zone.plays)
        at.instruments.add(instrument.name)
        const group = zone.generators.get(Generator.exclusiveClass) ?? 0
        if (group !== 0) at.groups.add(group)
      }
    }
  }

  const sounds = [...keys].sort(([a], [b]) => a - b).map(([note, at]): LibrarySound => {
    const names = namesOf([...at.samples].map((index) => font.samples[index]), [...at.instruments])
    const groups = [...at.groups]
    return {
      id: `${note}`,
      name: `${names[0]} (note ${note})`,
      ...(names.length > 1 && { otherNames: names.slice(1) }),
      note,
      regions: at.regions,
      ...(groups.length > 0 && { chokeGroups: groups, chokedBy: groups }),
    }
  })

  return {
    name,
    licence: font.licence,
    sounds,
    async sample(key) {
      const { header, frames } = samples.get(key)!
      // What is played at a rate that no sound has takes ages to mix, or is no sound.
      if (header.rate < 100 || header.rate > 200_000) throw new UnusableFile(`The sample ${quoted(key)} is broken.`)
      const all = await font.frames(header.start, Math.min(header.end, header.start + Math.min(MOST_FRAMES, frames)))
      return { kind: 'pcm16', rate: header.rate, channels: 1, samples: all }
    },
  }
}

interface SampleInUse {
  header: SampleHeader
  /** How many of its frames can be heard in this preset. */
  frames: number
}

/**
 * Gives every sample a name of its own, since the user is told the names of those that cannot be read, and two can have
 * the same. For each name it goes on counting where it was, so that thousands of the same do not take ages.
 */
function namesApart(): (name: string) => string {
  const taken = new Set<string>()
  const counts = new Map<string, number>()
  return (name) => {
    let count = counts.get(name) ?? 1
    let apart = name
    while (taken.has(apart)) apart = `${name} (${++count})`
    counts.set(name, count)
    taken.add(apart)
    return apart
  }
}

/** Longer is not heard: the import cuts there. A second more lets it see that there is something to cut. */
const framesHeard = ({ offset = 0, cents = 0 }: Omit<Region, 'sample'>, { rate }: SampleHeader) => Math.ceil(offset + (LONGEST + 1) * rate * 2 ** (within(cents, -4800, 4800) / 1200))

/** The generators that are read, by their number in SF2. */
const Generator = {
  startOffset: 0,
  endOffset: 1,
  loopStartOffset: 2,
  loopEndOffset: 3,
  startCoarse: 4,
  endCoarse: 12,
  pan: 17,
  delay: 33,
  attack: 34,
  hold: 35,
  decay: 36,
  sustain: 37,
  holdByKey: 39,
  decayByKey: 40,
  keyRange: 43,
  velocityRange: 44,
  loopStartCoarse: 45,
  fixedKey: 46,
  fixedVelocity: 47,
  attenuation: 48,
  loopEndCoarse: 50,
  coarseTune: 51,
  fineTune: 52,
  sampleModes: 54,
  scaleTuning: 56,
  exclusiveClass: 57,
  rootKey: 58,
} as const

/** What a generator is when an instrument does not say. For all others that is 0. */
const DEFAULTS: Record<number, number> = {
  [Generator.delay]: -12000,
  [Generator.attack]: -12000,
  [Generator.hold]: -12000,
  [Generator.decay]: -12000,
  [Generator.fixedKey]: -1,
  [Generator.fixedVelocity]: -1,
  [Generator.scaleTuning]: 100,
  [Generator.rootKey]: -1,
}

/**
 * The factor for `initialAttenuation`. By the specification it is 1, but the sound cards that SF2 was made for used 0.4,
 * libraries were set up by ear on them, and players such as FluidSynth do the same.
 */
const ATTENUATION = 0.4
/** In centibels. A loop under an envelope that ends below this is heard as one that ends in silence. */
const AS_GOOD_AS_SILENT = 600

type PlayedOnKey = Omit<Region, 'sample'> & Required<Pick<Region, 'velocities'>>

/** How a zone plays its sample on a key, or null when it does not. */
function regionOf(presetZone: Zone, zone: Zone, sample: SampleHeader, note: number): PlayedOnKey | null {
  /** What only an instrument can say. */
  const own = (generator: number) => zone.generators.get(generator) ?? DEFAULTS[generator] ?? 0
  /** What a preset adds to. */
  const sum = (generator: number) => own(generator) + (presetZone.generators.get(generator) ?? 0)
  const frames = (fine: number, coarse: number) => own(fine) + own(coarse) * 32768

  const [softest, hardest] = overlap(presetZone, zone, Generator.velocityRange)
  const length = sample.end - sample.start
  const offset = Math.max(0, frames(Generator.startOffset, Generator.startCoarse))
  const end = Math.min(length, length + frames(Generator.endOffset, Generator.endCoarse))
  if (hardest < Math.max(1, softest) || offset >= end) return null

  const key = isMidi(own(Generator.fixedKey)) ? own(Generator.fixedKey) : note
  const root = [own(Generator.rootKey), sample.rootKey].find(isMidi) ?? 60
  const cents = (key - root) * sum(Generator.scaleTuning) + sum(Generator.coarseTune) * 100 + sum(Generator.fineTune) + sample.correction
  if (sample.rate * 2 ** (cents / 1200) > FASTEST) return null
  const velocity = own(Generator.fixedVelocity)

  const seconds = (timecents: number, most: number) => (timecents <= -12000 ? 0 : 2 ** (Math.min(timecents, most) / 1200))
  const sustain = sum(Generator.sustain)
  const byKey = (generator: number) => (60 - key) * sum(generator)
  const envelope: Envelope = {
    delay: seconds(sum(Generator.delay), 5000),
    attack: seconds(sum(Generator.attack), 8000),
    // Without a fall there is nothing that could be held.
    ...(sustain > 0 && {
      hold: seconds(sum(Generator.hold) + byKey(Generator.holdByKey), 5000),
      decay: seconds(sum(Generator.decay) + byKey(Generator.decayByKey), 8000),
      sustain: sustain >= AS_GOOD_AS_SILENT ? 0 : 10 ** (-sustain / 200),
    }),
  }
  const loop = {
    from: sample.loopStart - sample.start + frames(Generator.loopStartOffset, Generator.loopStartCoarse),
    end: Math.min(end, sample.loopEnd - sample.start + frames(Generator.loopEndOffset, Generator.loopEndCoarse)),
  }
  // A sound that is held until the key is let go would never end: a drum's key is not held. It is played once instead.
  const isLooped = (own(Generator.sampleModes) & 1) === 1 && envelope.sustain === 0 && loop.from >= 0 && loop.from < loop.end

  return {
    velocities: [Math.max(1, softest), hardest],
    offset,
    end,
    ...(isLooped && { loop }),
    level: (-ATTENUATION * within(sum(Generator.attenuation), 0, 1440)) / 10,
    ...(velocity > 0 && { loudness: () => bySquare(Math.min(127, velocity)) }),
    pan: within(sum(Generator.pan), -500, 500) / 500,
    cents,
    ...((envelope.delay || envelope.attack || sustain > 0) && { envelope }),
  }
}

const within = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value))
const isMidi = (value: number) => value >= 0 && value <= 127

/** The keys or velocities that both zones are for. The lowest is in the lower byte. Without any the second is below the first. */
function overlap(presetZone: Zone, zone: Zone, generator: number): [lowest: number, highest: number] {
  const ranges = [presetZone, zone].map(({ generators }) => generators.get(generator) ?? 0x7f00)
  return [Math.max(...ranges.map((range) => range & 0xff)), Math.min(127, ...ranges.map((range) => (range >> 8) & 0xff))]
}

/**
 * What a key is called, the best name first. Its samples mostly say what it is, since one instrument can have all the
 * drums. Where they say nothing, the instrument may.
 */
function namesOf(samples: SampleHeader[], instruments: string[]): string[] {
  const names = [...new Set([commonName(samples), ...instruments.slice(0, 5)])].filter(Boolean)
  const best = names.find((name) => meaningOf(name)) ?? names[0] ?? 'Sound'
  return [best, ...names.filter((name) => name !== best)].slice(0, 3)
}

/**
 * One name for all the samples of a key: "2-Kick_L", "2-Kick_R" and "4-Kick_L" are "Kick". A number that differs
 * between them counts recordings or velocities. One that does not, as in "Tom 1", belongs to the name.
 */
function commonName(samples: SampleHeader[]): string {
  const alike = new Map<string, string[]>()
  for (const { name, side } of samples) {
    // Only of a stereo pair: "Crash L" can also be the cymbal on the left.
    const plain = (side ? name.replace(/[-_. ]*(\((l|r|left|right)\)|[-_. ](l|r|left|right))$/i, '') : name).replace(/[-_ ]+v(el)?[-_. ]?\d+$/i, '')
    const shape = plain.replace(/\d+/g, '0')
    const others = alike.get(shape)
    if (others) others.push(plain)
    else alike.set(shape, [plain])
  }
  const [first = '', ...others] = [...alike.values()].reduce((most, names) => (names.length > most.length ? names : most), [])
  const numbers = others.map((name) => name.match(/\d+/g) ?? [])
  let index = -1
  const common = first.replace(/\d+/g, (number) => {
    index++
    return numbers.every((other) => other[index] === number) ? number : ''
  })
  // "13-Tom" is a tom of 13 inches. A number set off like this is otherwise taken for one that counts.
  return common.replace(/^[-_. ]+|[-_. ]+$/g, '').replace(/^(\d+)[-_](?=\D*$)/, '$1 ') || first
}
