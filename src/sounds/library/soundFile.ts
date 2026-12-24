/**
 * What a sound file says of itself before it is decoded: its sample rate, and how much it can become. The browser tells
 * neither, and unpacks a file whatever comes of it: 24 kB of silence can fill the memory of a tablet.
 *
 * The file is not trusted (rule I4). Browsers do not go by the length in a header but decode what is there, so what is
 * there is counted. Where a file can be taken in two ways, it is counted as the longer one.
 */

import { type LibraryFile, quoted, UnusableFile } from '../archive/files'
import type { SampleData } from '../model'

/** Rates that browsers decode at. Above 48 kHz there is nothing to hear. */
const [LOWEST_RATE, HIGHEST_RATE] = [8000, 48000]
/** What is decoded at when the file does not say its rate. */
const USUAL_RATE = 44100

/** The most numbers, over all channels, that a file may become: 128 MB. In stereo at 96 kHz it is almost three minutes. */
export const MOST_VALUES = 32_000_000
/** The most bytes of a file. No format needs more than 4 for each number, but for one that is hardly ever used. */
export const MOST_SAMPLE_BYTES = 4 * MOST_VALUES

/** The content of a sound file in a library. One that is too large in any format is not unpacked first (rule I4). */
export async function contentOf(file: LibraryFile): Promise<SampleData> {
  if (file.size > MOST_SAMPLE_BYTES) throw new UnusableFile(`${quoted(file.name)} is too large for a sound.`)
  return { kind: 'encoded', bytes: await file.read() }
}

/** A file with parts, such as WAV, says all that is needed in one of the first. */
const MOST_CHUNKS = 50
/** What is taken for one byte of a format that is not known here, so that such a file may only be small. */
const VALUES_IN_UNKNOWN_BYTE = 64

export interface SoundFile {
  /** As its header has it. undefined: it does not say, or it is not read here. */
  rate?: number
  /** The rate that it is best decoded at, so that nothing is lost by changing it. */
  decodedAt: number
  /** How many numbers it can become at most, over all channels. */
  values: number
}

/** Its rate, and how many numbers it becomes at that rate at most. */
interface Found {
  rate?: number
  values: number
}

export function readSoundFile(content: ArrayBuffer): SoundFile {
  const bytes = new Uint8Array(content)
  const file: File = { bytes, view: new DataView(content), tag: (at, length = 4) => String.fromCharCode(...bytes.subarray(at, at + length)) }
  const { rate: said, values } = foundIn(file)
  const rate = said !== undefined && said > 0 && Number.isFinite(said) ? said : undefined
  const decodedAt = Math.min(HIGHEST_RATE, Math.max(LOWEST_RATE, rate ?? USUAL_RATE))
  // One of a very low rate gets longer.
  return { rate, decodedAt, values: values * Math.max(1, decodedAt / (rate ?? USUAL_RATE)) }
}

interface File {
  bytes: Uint8Array
  view: DataView
  /** The letters that stand at a place. */
  tag(at: number, length?: number): string
}

function foundIn(file: File): Found {
  const { bytes, tag } = file
  if (/^(RIFF|RF64|BW64)$/.test(tag(0)) && tag(8) === 'WAVE') return wavIn(file)
  if (tag(0) === 'FORM' && /^AIF[FC]$/.test(tag(8))) return aiffIn(file)
  if (tag(0) === 'fLaC') return flacIn(file)
  // The other formats are all compressed, and need far less than a byte for each number.
  if (bytes.length > MOST_VALUES) return { values: Infinity }
  if (tag(0) === 'OggS') return oggIn(file)
  // Matroska and WebM: how long they are cannot be told here, and no library has them.
  if (bytes[0] === 0x1a && tag(1, 3) === 'E\xdf\xa3') return { values: Infinity }
  // In a file that is one of these, browsers can still find something of the others.
  const values = valuesInMp4(file) + valuesInMpeg(bytes) + flacFramesIn(bytes)
  const isKnown = tag(4) === 'ftyp' || valuesOfMpegAt(bytes, tag(0, 3) === 'ID3' ? endOfTag(bytes) : 0) > 0
  return { values: isKnown && values > 0 ? values : Math.max(values, unknown(bytes)) }
}

/** The most that a file of an unknown format can become. */
const unknown = (bytes: Uint8Array) => bytes.length * VALUES_IN_UNKNOWN_BYTE

/** The first part of this name in a file that is made of parts, as the place where its content begins. */
function chunkIn({ bytes, view, tag }: File, name: string, isLittle: boolean): number | undefined {
  let at = 12
  for (let count = 0; count < MOST_CHUNKS && at + 8 <= bytes.length; count++) {
    if (tag(at) === name) return at + 8
    const size = view.getUint32(at + 4, isLittle)
    at += 8 + size + (size % 2)
  }
}

/** The formats of a WAV file that have a number for each value, and the bits it can have: whole ones, those with a point, A-law, µ-law, and two of 4 bits. */
const PLAIN_WAV: Record<number, number[]> = { 1: [8, 16, 24, 32], 3: [32, 64], 6: [8], 7: [8], 2: [4], 17: [4] }
/** MP2 and MP3. */
const MPEG_IN_WAV = [0x50, 0x55]
const WAV_WITH_MORE = 0xfffe

function wavIn(file: File): Found {
  const { bytes, view } = file
  const at = chunkIn(file, 'fmt ', true)
  // No browser can do anything with one that does not say what is in it.
  if (at === undefined || at + 16 > bytes.length) return { values: Infinity }
  const said = view.getUint16(at, true)
  const format = said === WAV_WITH_MORE && at + 26 <= bytes.length ? view.getUint16(at + 24, true) : said
  const inMpeg = MPEG_IN_WAV.includes(format) ? valuesInMpeg(bytes) : 0
  const values = format in PLAIN_WAV ? plainValues(bytes, view.getUint16(at + 14, true), PLAIN_WAV[format]) : inMpeg || Math.max(valuesInMpeg(bytes), unknown(bytes))
  return { rate: view.getUint32(at + 4, true), values }
}

/** How many numbers of so many bits there are in it. For a size that there is not, each byte is taken for one. */
const plainValues = (bytes: Uint8Array, bits: number, sizes: number[]) => bytes.length / (sizes.includes(bits) ? bits / 8 : 1)

const WHOLE = [8, 16, 24, 32]
/** What AIFC calls values that are not compressed, and the bits they can have. */
const PLAIN_AIFC: Record<string, number[]> = { NONE: WHOLE, twos: WHOLE, sowt: WHOLE, in24: [24], in32: [32], fl32: [32], FL32: [32], fl64: [64], FL64: [64] }

function aiffIn(file: File): Found {
  const { bytes, view, tag } = file
  const at = chunkIn(file, 'COMM', false)
  if (at === undefined || at + 18 > bytes.length) return { values: Infinity }
  const [bits, sizes] = [view.getUint16(at + 6), tag(8) === 'AIFF' ? WHOLE : PLAIN_AIFC[tag(at + 18)]]
  // The rate is a number of 80 bits: where its point is, then the digits.
  const rate = view.getUint32(at + 10) * 2 ** ((view.getUint16(at + 8) & 0x7fff) - 16383 - 31)
  return { rate, values: sizes?.includes(bits) ? bytes.length / (bits / 8) : Infinity }
}

function flacIn({ bytes, view }: File): Found {
  if (bytes.length < 26) return { values: bytes.length }
  // 20 bits, after the block and frame sizes of the first block. Then come 3 bits for the channels, and the length in 36.
  const rate = view.getUint32(18) >>> 12
  const channels = ((bytes[20] >> 1) & 7) + 1
  const said = (bytes[21] & 15) * 2 ** 32 + view.getUint32(22)
  return { rate, values: Math.max(said * channels, flacFramesIn(bytes)) }
}

/** The numbers in all the frames of FLAC. Each has a header with a checksum, so hardly anything else is taken for one. */
function flacFramesIn(bytes: Uint8Array): number {
  let values = 0
  for (let at = 0; at < bytes.length; at++) {
    if (bytes[at] !== 0xff || (bytes[at + 1] & 0xfe) !== 0xf8) continue
    const [size, rate, channels] = [bytes[at + 2] >> 4, bytes[at + 2] & 15, bytes[at + 3] >> 4]
    if (size === 0 || rate === 15 || channels > 10 || (bytes[at + 3] & 1) === 1) continue
    // Its number is written as a letter of UTF-8 is, in up to 7 bytes.
    const ones = Math.clz32(~(bytes[at + 4] << 24))
    const behind = at + 4 + Math.max(1, ones)
    const [sizeBytes, rateBytes] = [size === 6 ? 1 : size === 7 ? 2 : 0, rate === 12 ? 1 : rate > 12 ? 2 : 0]
    const end = behind + sizeBytes + rateBytes
    if (end >= bytes.length || crc8(bytes, at, end) !== bytes[end]) continue
    const written = sizeBytes === 1 ? bytes[behind] + 1 : bytes[behind] * 256 + bytes[behind + 1] + 1
    const frames = size === 1 ? 192 : size < 6 ? 576 << (size - 2) : size < 8 ? written : 256 << (size - 8)
    values += frames * (channels < 8 ? channels + 1 : 2)
  }
  return values
}

const CRC_TABLE = Uint8Array.from({ length: 256 }, (_, byte) => {
  let crc = byte
  for (let bit = 0; bit < 8; bit++) crc = (crc << 1) ^ (crc & 0x80 ? 0x07 : 0)
  return crc
})

function crc8(bytes: Uint8Array, from: number, end: number): number {
  let crc = 0
  for (let at = from; at < end; at++) crc = CRC_TABLE[crc ^ bytes[at]]
  return crc
}

const lettersOf = (name: string) => Array.from(name, (letter) => letter.charCodeAt(0))
/** Whether these letters stand at a place. Asked for every place of a file, so it makes no text of them. */
function isAt(bytes: Uint8Array, at: number, letters: number[]): boolean {
  for (let index = 0; index < letters.length; index++) if (bytes[at + index] !== letters[index]) return false
  return true
}

/** What every page of Ogg begins with, with the only version there is. */
const OGG = lettersOf('OggS\0')

/** What is in the packets of an Ogg file. */
interface OggStream {
  rate?: number
  channels: number
  /** How many frames a packet becomes that begins at a place. */
  framesOf(at: number): number
}

/**
 * Its pages say of what length their packets are, and the first page of a stream what they are. Every page counts, also
 * one that seems to be in another: a browser that finds a page broken goes on looking within it.
 */
function oggIn(file: File): Found {
  const { bytes } = file
  let first: OggStream | undefined
  let stream: OggStream | undefined
  let values = 0
  for (let at = 0; at + 27 <= bytes.length; at++) {
    if (!isAt(bytes, at, OGG)) continue
    const [flags, count] = [bytes[at + 5], bytes[at + 26]]
    let packet = at + 27 + count
    if (flags & 2 || !stream) {
      stream = streamAt(file, packet)
      first ??= stream
    }
    let isBegun = (flags & 1) === 1
    for (const size of bytes.subarray(at + 27, at + 27 + count)) {
      if (!isBegun) values += stream.framesOf(packet) * stream.channels
      packet += size
      // A packet of this size goes on in the next piece.
      isBegun = size === 255
    }
  }
  return { rate: first?.rate, values }
}

function streamAt({ bytes, view, tag }: File, at: number): OggStream {
  if (tag(at, 7) === '\x01vorbis' && at + 29 <= bytes.length) {
    // Each block overlaps with the next by half. The larger of its two sizes is in the upper half of the byte.
    const frames = 2 ** (bytes[at + 28] >> 4) / 2
    return { rate: view.getUint32(at + 12, true), channels: bytes[at + 11], framesOf: () => frames }
  }
  // Opus is always decoded at 48 kHz, whatever was recorded.
  if (tag(at, 8) === 'OpusHead' && at + 10 <= bytes.length) return { rate: 48000, channels: bytes[at + 9], framesOf: (packet) => opusFrames(bytes, packet) }
  // No library has anything else in it.
  return { channels: 2, framesOf: () => Infinity }
}

/** The first byte of a packet of Opus says how long its frames are and how many it has. There are 48 for a millisecond. */
function opusFrames(bytes: Uint8Array, at: number): number {
  const [config, code] = [bytes[at] >> 3, bytes[at] & 3]
  const milliseconds = config < 12 ? [10, 20, 40, 60][config & 3] : config < 16 ? [10, 20][config & 1] : [2.5, 5, 10, 20][config & 3]
  const count = code === 0 ? 1 : code === 3 ? (bytes[at + 1] ?? 0) & 63 : 2
  return Math.min(120, milliseconds * count) * 48
}

const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350]
const MOST_CHANNELS = 8

/** What 1024 frames of AAC become, by the numbers for the rate and the channels in it. */
function valuesInAac(rate: number, channels: number): number {
  // 0 leaves the channels open. In mono there can be a second side, which is not told here.
  const most = channels === 0 || channels > 6 ? MOST_CHANNELS : Math.max(2, channels)
  return (1024 * most * HIGHEST_RATE) / AAC_RATES[rate]
}

/** What a piece of the other things that an MP4 file can have in it becomes at most. MP3 is refused, which no library has there. */
const IN_MP4: [name: string, values: number][] = [['.mp3', Infinity], ['fLaC', 65535 * MOST_CHANNELS * 6], ['alac', 16384 * MOST_CHANNELS * 6], ['Opus', 5760 * MOST_CHANNELS]]

/** What a stream of AAC is said to be. With another number it is MP3, whatever comes after it. */
const AAC_STREAM = 0x40
/** AAC, and what is added to it for low rates. */
const PLAIN_AAC = [2, 5, 29]

/**
 * The same for AAC, by what stands at this place: descriptions in one another, each with a number, its length and its
 * content. Only the way that all encoders write it is read. Anything else is refused.
 */
function valuesInPieceAt(bytes: Uint8Array, esds: number): number {
  const inside = (at: number, kind: number) => {
    if (bytes[at] !== kind) return Infinity
    // All bytes of a length but the last have their highest bit set.
    while (bytes[++at] & 0x80);
    return at + 1
  }
  const outer = inside(esds + 8, 3)
  // These would put more in between.
  const hasFlags = (bytes[outer + 2] & 0xe0) !== 0
  const stream = inside(outer + 3, 4)
  const at = inside(stream + 13, 5)
  const [first, second] = [bytes[at], bytes[at + 1]]
  const [rate, channels] = [((first & 7) << 1) | (second >> 7), (second >> 3) & 15]
  const isPlain = !hasFlags && bytes[stream] === AAC_STREAM && PLAIN_AAC.includes(first >> 3) && rate in AAC_RATES && channels >= 1 && channels <= 7
  return isPlain ? valuesInAac(rate, channels) : Infinity
}

/** Its tables say how many pieces it has. More are never decoded. In most files there is one table. */
function valuesInMp4({ bytes, view }: File): number {
  // How many there are stands behind the version and, in some tables, the size that all of them have.
  const counts = ([['stsz', 12], ['stz2', 12], ['trun', 8]] as const).flatMap(([name, behind]) =>
    placesOf(bytes, name).map((at) => (at + behind + 4 <= bytes.length ? view.getUint32(at + behind) : 0)),
  )
  const pieces = counts.reduce((sum, count) => sum + count, 0)
  if (pieces === 0) return 0
  const inPiece = [...placesOf(bytes, 'esds').map((at) => valuesInPieceAt(bytes, at)), ...IN_MP4.filter(([name]) => placesOf(bytes, name).length > 0).map(([, values]) => values)]
  return pieces * (inPiece.length > 0 ? inPiece.reduce((most, values) => Math.max(most, values)) : Infinity)
}

function placesOf(bytes: Uint8Array, name: string): number[] {
  const places: number[] = []
  const letters = lettersOf(name)
  for (let at = 0; at < bytes.length; at++) if (isAt(bytes, at, letters)) places.push(at)
  return places
}

const MPEG_RATES = [44100, 48000, 32000]

/**
 * MP3, and AAC that is in no other file. Both are frames with a header each, which can begin anywhere. The rates can
 * change, so all is counted at the highest one that is decoded at.
 */
function valuesInMpeg(bytes: Uint8Array): number {
  let values = 0
  for (let at = 0; at < bytes.length; at++) if (bytes[at] === 0xff) values += valuesOfMpegAt(bytes, at)
  return values
}

/** What the frame there becomes. 0: none begins there. */
function valuesOfMpegAt(bytes: Uint8Array, at: number): number {
  const [first, second, third] = [bytes[at], bytes[at + 1], bytes[at + 2]]
  if (first !== 0xff || (second & 0xe0) !== 0xe0) return 0
  const [version, layer] = [(second >> 3) & 3, (second >> 1) & 3]
  if (layer === 0) {
    const rate = (third >> 2) & 15
    if ((second & 0xf0) !== 0xf0 || !(rate in AAC_RATES)) return 0
    return valuesInAac(rate, ((third & 1) << 2) | (bytes[at + 3] >> 6)) * ((bytes[at + 6] & 3) + 1)
  }
  if (version === 1 || third >> 4 === 15 || ((third >> 2) & 3) === 3) return 0
  const rate = MPEG_RATES[(third >> 2) & 3] / (version === 3 ? 1 : version === 2 ? 2 : 4)
  // The first of its layers has fewer than the others.
  return (2 * (version === 3 ? 1152 : 576) * HIGHEST_RATE) / rate
}

/** Where a tag with the title, a picture and more ends that MP3 files begin with. Its length has 7 bits in each byte. */
const endOfTag = (bytes: Uint8Array) => bytes.subarray(6, 10).reduce((size, byte) => size * 128 + (byte & 127), 0) + 10
