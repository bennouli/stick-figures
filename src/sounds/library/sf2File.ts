/**
 * The parts of an SF2 file: its description, the tables of its presets, instruments and samples, and where its sound
 * lies. The sound is never read here, so a bank of 400 MB costs no more memory than its tables. The file is untrusted:
 * every number in it that says where something is, or how much of it there is, is checked before it is used.
 */

import { type LibraryFile, quoted, UnusableFile } from '../archive/files'

/** What a preset or an instrument has for some keys and velocities: its generators by their number, as they are in the file. */
export interface Zone {
  generators: Map<number, number>
  /** The instrument of a preset's zone, the sample of an instrument's: its place in the table. */
  plays: number
}

export interface Preset {
  name: string
  bank: number
  program: number
  zones(): Zone[]
}

export interface SampleHeader {
  name: string
  /** In frames from the start of all the sound. */
  start: number
  end: number
  loopStart: number
  loopEnd: number
  rate: number
  rootKey: number
  /** In cents. */
  correction: number
  /** For one side of a stereo pair, the sample of the other. */
  link: number
  side?: 'left' | 'right'
  /** It was in the memory of a sound card, and is not in the file. */
  isElsewhere: boolean
}

export interface SoundFont {
  name: string
  licence?: string
  presets: Preset[]
  instruments: { name: string; zones(): Zone[] }[]
  samples: SampleHeader[]
  /** Reads 16-bit sound, from the first of these frames to before the last. Fails with a sentence when it is not all there. */
  frames(from: number, to: number): Promise<Int16Array>
}

/** The generators whose value is the sample or the instrument of a zone. */
const INSTRUMENT = 41
const SAMPLE = 53
/** There are none above this. */
const LAST_GENERATOR = 60

/** The tables point at each other with 16 bits, so more than this cannot be reached. One record more marks the end. */
const MOST_RECORDS = 65_537
/** In the whole file. SF2 has 3 parts with about 10 chunks each. */
const MOST_CHUNKS = 100
/** The longest text that the description may have, and the longest name. */
const LONGEST_TEXT = 65_536
const LONGEST_NAME = 100

/** What a file of this format starts with. */
export const isSoundFont = (start: Uint8Array) => start.length >= 12 && textOf(start.subarray(0, 4)) === 'RIFF' && textOf(start.subarray(8, 12)) === 'sfbk'

export async function readSoundFont(file: LibraryFile): Promise<SoundFont> {
  const broken = () => new UnusableFile(`${quoted(file.name)} is broken, or a part of it is missing.`)
  const read = readerOf(file, broken)
  let chunkCount = 0
  const count = () => {
    if (++chunkCount > MOST_CHUNKS) throw broken()
  }
  const chunks = (from: number, to: number) => chunksIn(read, from, to, count, broken)
  // What comes after the end that the file itself gives is not part of it.
  const size = 8 + new DataView(await read(4, 8)).getUint32(0, true)

  const parts = new Map<string, Map<string, Chunk>>()
  for (const { id, from, to } of (await chunks(12, Math.min(size, file.size))).values()) {
    if (id !== 'LIST' || to - from < 4) continue
    parts.set(textOf(new Uint8Array(await read(from, from + 4))), await chunks(from + 4, to))
  }
  const [info, sound, tables] = ['INFO', 'sdta', 'pdta'].map((id) => parts.get(id))
  if (!tables) throw broken()

  const text = async (id: string) => {
    const chunk = info?.get(id)
    return chunk ? textOf(new Uint8Array(await read(chunk.from, Math.min(chunk.to, chunk.from + LONGEST_TEXT)))).trim() : ''
  }
  const version = info?.get('ifil')
  const major = version && version.to - version.from >= 2 ? new DataView(await read(version.from, version.from + 2)).getUint16(0, true) : 2

  const table = async (id: string, recordSize: number) => {
    const chunk = tables.get(id)
    const count = chunk ? (chunk.to - chunk.from) / recordSize : 0
    // Every table ends with a record that only says where the one before it ends.
    if (!chunk || count < 1 || count > MOST_RECORDS || !Number.isInteger(count)) throw broken()
    const view = new DataView(await read(chunk.from, chunk.to))
    return { count: count - 1, view, name: (index: number) => textOf(new Uint8Array(view.buffer, index * recordSize, 20)).trim() }
  }

  const headers = await table('shdr', 46)
  const samples = Array.from({ length: headers.count }, (_, index): SampleHeader & { isPacked: boolean } => {
    const at = index * 46
    const type = headers.view.getUint16(at + 44, true)
    const uint32 = (offset: number) => headers.view.getUint32(at + offset, true)
    return {
      name: headers.name(index),
      start: uint32(20),
      end: uint32(24),
      loopStart: uint32(28),
      loopEnd: uint32(32),
      rate: uint32(36),
      rootKey: headers.view.getUint8(at + 40),
      correction: headers.view.getInt8(at + 41),
      link: headers.view.getUint16(at + 42, true),
      side: type & 4 ? 'left' : type & 2 ? 'right' : undefined,
      isElsewhere: (type & 0x8000) !== 0,
      isPacked: (type & 0x8010) === 0x10,
    }
  })
  if (major >= 3 || samples.some(({ isPacked }) => isPacked)) {
    throw new UnusableFile(`${quoted(file.name)} is an SF3 file. Its sounds are compressed, and only SF2 files can be read here.`)
  }
  const data = sound?.get('smpl')
  if (!data) throw broken()

  /** The zones that each record of a table has, in order. A record says where its zones begin, and the next one where they end. */
  const holders = async (id: string, recordSize: number, bagAt: number, bagId: string, generatorId: string, played: number) => {
    const [records, bags, generators] = [await table(id, recordSize), await table(bagId, 4), await table(generatorId, 4)]
    const firstBag = (index: number) => records.view.getUint16(index * recordSize + bagAt, true)
    const firstGenerator = (bag: number) => bags.view.getUint16(bag * 4, true)
    for (let index = 0; index < records.count; index++) if (firstBag(index) > firstBag(index + 1)) throw broken()
    if (firstBag(records.count) > bags.count) throw broken()

    const zones = (index: number): Zone[] => {
      const found: Zone[] = []
      let shared = new Map<number, number>()
      for (let bag = firstBag(index); bag < firstBag(index + 1); bag++) {
        const [from, to] = [firstGenerator(bag), firstGenerator(bag + 1)]
        if (from > to || to > generators.count) throw broken()
        const own = new Map<number, number>()
        // What comes after the sample or the instrument does not count.
        for (let at = from; at < to && !own.has(played); at++) {
          const generator = generators.view.getUint16(at * 4, true)
          if (generator <= LAST_GENERATOR) own.set(generator, generators.view.getInt16(at * 4 + 2, true))
        }
        const plays = own.get(played)
        if (plays !== undefined) found.push({ generators: new Map([...shared, ...own]), plays: plays & 0xffff })
        // The first zone, when it plays nothing, says what holds for all the others unless they say otherwise.
        else if (bag === firstBag(index)) shared = own
      }
      return found
    }
    return { records, holders: Array.from({ length: records.count }, (_, index) => ({ name: records.name(index), zones: once(() => zones(index)) })) }
  }
  const presets = await holders('phdr', 38, 24, 'pbag', 'pgen', INSTRUMENT)
  const instruments = await holders('inst', 22, 20, 'ibag', 'igen', SAMPLE)

  return {
    name: ((await text('INAM')) || file.name.replace(/^.*\//, '').replace(/\.\w+$/, '')).slice(0, LONGEST_NAME),
    licence: (await Promise.all(['ICOP', 'ICMT'].map(text))).filter(Boolean).join('\n') || undefined,
    presets: presets.holders.map((preset, index) => ({
      ...preset,
      program: presets.records.view.getUint16(index * 38 + 20, true),
      bank: presets.records.view.getUint16(index * 38 + 22, true),
    })),
    instruments: instruments.holders,
    samples,
    frames: async (from, to) => {
      if (from < 0 || to < from || to * 2 > data.to - data.from) throw broken()
      return new Int16Array(await read(data.from + from * 2, data.from + to * 2))
    },
  }
}

type Read = (from: number, to: number) => Promise<ArrayBuffer>
interface Chunk {
  id: string
  /** Where its content begins, and where it ends. */
  from: number
  to: number
}

/** Reads a part of a file. One that is packed is unpacked once, and stays in memory as long as the library is in use. */
function readerOf(file: LibraryFile, broken: () => UnusableFile): Read {
  const whole = once(() => file.read())
  return async (from, to) => {
    const part = file.slice ? await file.slice(from, to) : (await whole()).slice(from, to)
    if (part.byteLength !== to - from) throw broken()
    return part
  }
}

/** The chunks that lie one after the other in a part of a file, by their name. The first of a name counts, but for lists, which all have the same. */
async function chunksIn(read: Read, from: number, to: number, count: () => void, broken: () => UnusableFile): Promise<Map<string, Chunk>> {
  const chunks = new Map<string, Chunk>()
  // A list may end with a byte that fills it up.
  for (let at = from; at + 8 <= to; ) {
    count()
    const head = new DataView(await read(at, at + 8))
    const id = textOf(new Uint8Array(head.buffer, 0, 4))
    const chunk = { id, from: at + 8, to: at + 8 + head.getUint32(4, true) }
    if (chunk.to > to) throw broken()
    chunks.set(id === 'LIST' || chunks.has(id) ? `${id} ${at}` : id, chunk)
    at = chunk.to + ((chunk.to - chunk.from) % 2)
  }
  return chunks
}

/** Text up to the first 0. Older programs did not write UTF-8. */
function textOf(bytes: Uint8Array): string {
  const end = bytes.indexOf(0)
  const text = end < 0 ? bytes : bytes.subarray(0, end)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(text)
  } catch {
    return new TextDecoder('windows-1252').decode(text)
  }
}

function once<T>(make: () => T): () => T {
  let made: { value: T } | undefined
  return () => (made ??= { value: make() }).value
}
