/** Makes a sound set of a library, once it is known which sound belongs to which drum. */

import { type Instrument, KIT } from '@/exercise/model'
import { quoted, UnusableFile } from '../archive/files'
import type { DrumSound, SampleData, SoundSet } from '../model'
import { bySquare, type Library, type LibrarySound, type Region } from './library'
import { type Mapping, missingFrom } from './match'
import { type Decoded, type Mixed, startMix, STORED_PEAK } from './mix'
import { plan } from './select'
import { MOST_VALUES, readSoundFile } from './soundFile'

/**
 * Decodes a sound file, at best at this rate, so that nothing is lost by changing it. Fails when it cannot. The bytes
 * may be gone afterwards, as they are after `decodeAudioData`.
 */
export type Decode = (bytes: ArrayBuffer, rate: number) => Promise<Decoded>

export interface Making {
  decode: Decode
  /**
   * Gets each sample as soon as it is made, and is waited for. A library can come to 400 MB, so they are not collected
   * here. The set that they belong to comes at the end.
   */
  keep(key: string, data: SampleData): Promise<void>
  /** How many takes of all are done. */
  onProgress?(done: number, of: number): void
  /** Ends it early. It fails with the signal's reason, and what was kept until then is of no use. */
  signal?: AbortSignal
}

export interface Made {
  /** Without an id: that is for whoever stores it. */
  set: Omit<SoundSet, 'id'>
  /** The files that could not be read or decoded. The set does without them (rule I10). */
  unreadable: string[]
}

/** Loud, but not the loudest: what a library's sound is tried at. */
const TRIED_AT = 100

/** Chooses, mixes and measures the samples of every drum that has a sound. Without a kick or a snare it fails with a sentence. */
export async function make(library: Library, mapping: Mapping, { decode, keep, onProgress, signal }: Making): Promise<Made> {
  refuseWithout(missingFrom(mapping), 'has no sound for')
  const unreadable = new Set<string>()
  const drums = (Object.keys(KIT) as Instrument[]).filter((drum) => mapping[drum] !== undefined)
  // Two drums can have the same sound. It is made once.
  const planned = new Map(
    drums.map((drum) => {
      const sound = soundOf(library, mapping[drum]!)
      return [sound, { name: drum, layers: plan(sound) }]
    }),
  )

  const takes = [...planned.values()].flatMap(({ layers }) => layers.flatMap((layer) => layer.takes)).length
  let done = 0
  let loudest = 0
  const made = new Map<LibrarySound, DrumSound['layers']>()
  for (const [sound, { name, layers }] of planned) {
    const madeLayers: DrumSound['layers'] = []
    for (const [layerIndex, layer] of layers.entries()) {
      const madeTakes: DrumSound['layers'][number]['takes'] = []
      for (const [takeIndex, regions] of layer.takes.entries()) {
        const mixed = await mix(library, regions, layer.upTo, { decode, signal, unreadable })
        if (mixed) {
          const sample = `${name}-${layerIndex + 1}-${takeIndex + 1}`
          await keep(sample, mixed.data)
          loudest = Math.max(loudest, mixed.peak)
          madeTakes.push({ sample, gain: mixed.peak, seconds: mixed.seconds, channels: mixed.data.channels })
        }
        onProgress?.(++done, takes)
        await pause()
        signal?.throwIfAborted()
      }
      if (madeTakes.length > 0) madeLayers.push({ upTo: layer.upTo, takes: madeTakes })
    }
    if (madeLayers.length > 0) made.set(sound, madeLayers)
  }

  const heard = drums.flatMap((drum) => {
    const sound = soundOf(library, mapping[drum]!)
    const layers = made.get(sound)
    return layers ? [{ drum, sound, layers }] : []
  })
  const missing = missingFrom(Object.fromEntries(heard.map(({ drum, sound }) => [drum, sound.id])))
  const theirs = new Set(missing.flatMap((drum) => soundOf(library, mapping[drum]!).regions.map(({ sample }) => sample)))
  refuseWithout(missing, 'has no sound that can be read for', [...unreadable].filter((file) => theirs.has(file)))

  // Only now is it known which stroke is the loudest. It peaks at full level, and the others keep their distance to it.
  const levelled = (layers: DrumSound['layers']) =>
    layers.map((layer) => ({ ...layer, takes: layer.takes.map((take) => ({ ...take, gain: take.gain / loudest / STORED_PEAK })) }))
  const chokes = chokesOf(heard)
  const { name, licence } = library
  return {
    set: {
      name,
      ...(licence !== undefined && { licence }),
      drums: Object.fromEntries(heard.map(({ drum, layers }) => [drum, { layers: levelled(layers), ...chokes.get(drum) }])),
    },
    unreadable: [...unreadable],
  }
}

/** One loud stroke of a sound, for the user to hear which one it is (rule I6). null: it cannot be read, or is silent. */
export async function trySound(library: Library, id: string, { decode, signal }: Pick<Making, 'decode' | 'signal'>): Promise<{ sample: SampleData | null; unreadable: string[] }> {
  const unreadable = new Set<string>()
  const layers = plan(soundOf(library, id))
  const layer = layers.find(({ upTo }) => upTo >= TRIED_AT)
  const mixed = layer ? await mix(library, layer.takes[0], layer.upTo, { decode, signal, unreadable }) : null
  return { sample: mixed?.data ?? null, unreadable: [...unreadable] }
}

function soundOf(library: Library, id: string): LibrarySound {
  const sound = library.sounds.find((each) => each.id === id)
  if (!sound) throw new Error(`The library has no sound ${id}`)
  return sound
}

/** `unreadable`: the files that are to blame, which the user is told (rule I10). */
function refuseWithout(missing: Instrument[], problem: string, unreadable: string[] = []): void {
  if (missing.length === 0) return
  const reason = unreadable.length > 0 ? ` ${listed(unreadable)} could not be read here.` : ''
  throw new UnusableFile(`The library ${problem} the ${missing.map((drum) => KIT[drum].label.toLowerCase()).join(' and the ')}.${reason}`)
}

/** So many files are named in a sentence. A drum can have hundreds. */
const MOST_NAMED = 3
function listed(files: string[]): string {
  const more = files.length - MOST_NAMED
  const names = files.slice(0, MOST_NAMED).map(quoted)
  if (more > 0) names.push(`${more} more file${more === 1 ? '' : 's'}`)
  return [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and ')
}

/** Reads, decodes and mixes the regions of one take, one after the other. */
async function mix(library: Library, regions: Region[], velocity: number, { decode, signal, unreadable }: Pick<Making, 'decode' | 'signal'> & { unreadable: Set<string> }): Promise<Mixed | null> {
  const mixing = startMix(velocity)
  let since = performance.now()
  for (const region of regions) {
    if (performance.now() - since > LONG) {
      await pause()
      since = performance.now()
    }
    signal?.throwIfAborted()
    if (unreadable.has(region.sample) || (region.loudness ?? bySquare)(velocity) === 0) continue
    const read = await readSample(library, region.sample, decode)
    if (read) mixing.add(region, read.sound, read.fileRate)
    else unreadable.add(region.sample)
  }
  signal?.throwIfAborted()
  return mixing.finish()
}

/** A sample as numbers, and the rate its library counts in. null: it is broken, far too long, or in a format the browser cannot decode. */
async function readSample(library: Library, key: string, decode: Decode): Promise<{ sound: Decoded; fileRate?: number } | null> {
  let data: SampleData
  try {
    data = await library.sample(key)
  } catch (reason) {
    if (reason instanceof UnusableFile) return null
    throw reason
  }
  if (data.kind === 'pcm16') return { sound: { rate: data.rate, channels: channelsOf(data) } }
  const { rate: fileRate, decodedAt, values } = readSoundFile(data.bytes)
  // Whatever it is, it is no sound of a drum, and decoding it could end the app.
  if (values > MOST_VALUES) return null
  try {
    return { sound: await decode(data.bytes, decodedAt), fileRate }
  } catch {
    return null
  }
}

function channelsOf({ channels, samples }: Extract<SampleData, { kind: 'pcm16' }>): Float32Array[] {
  return Array.from({ length: channels }, (_, channel) => {
    const values = new Float32Array(Math.floor(samples.length / channels))
    for (let frame = 0; frame < values.length; frame++) values[frame] = samples[frame * channels + channel] / 32768
    return values
  })
}

/**
 * Which drums stop which. A library's sound can belong to several groups, a drum of ours to one: so each drum that
 * stops another gets a group of its own.
 */
function chokesOf(drums: { drum: Instrument; sound: LibrarySound }[]): Map<Instrument, Pick<DrumSound, 'chokeGroup' | 'chokedBy'>> {
  const chokersOf = (stopped: LibrarySound) => {
    const groups = new Set(stopped.chokedBy)
    return drums.flatMap(({ sound }, index) => (sound.chokeGroups?.some((group) => groups.has(group)) ? [index + 1] : []))
  }
  const chokedBy = drums.map(({ sound }) => chokersOf(sound))
  const chokers = new Set(chokedBy.flat())
  return new Map(
    drums.map(({ drum }, index) => [drum, { ...(chokers.has(index + 1) && { chokeGroup: index + 1 }), ...(chokedBy[index].length > 0 && { chokedBy: chokedBy[index] }) }]),
  )
}

/** In milliseconds. After this the page gets its turn within a take as well. A pause can last 4 ms, too long for one after every region. */
const LONG = 50
/** Lets the page draw and take a tap on Cancel. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve))
