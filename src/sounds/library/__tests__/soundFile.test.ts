import { expect, test, vi } from 'vitest'
import { refusal } from '@/test/zip'
import { contentOf, readSoundFile } from '../soundFile'

/** Bytes from text and from numbers, each as [value, how many bytes, highest first]. */
function bytesOf(...parts: (string | [value: number, size: 1 | 2 | 4, isBigEndian?: boolean])[]): ArrayBuffer {
  return Uint8Array.from(
    parts.flatMap((part) => {
      if (typeof part === 'string') return [...part].map((letter) => letter.charCodeAt(0))
      const [value, size, isBigEndian] = part
      const bytes = Array.from({ length: size }, (_, index) => (value >>> (8 * index)) & 0xff)
      return isBigEndian ? bytes.reverse() : bytes
    }),
  ).buffer
}
type Parts = Parameters<typeof bytesOf>
const rateOf = (...parts: Parts) => readSoundFile(bytesOf(...parts)).rate
const valuesOf = (...parts: Parts) => readSoundFile(bytesOf(...parts)).values

const wav = (rate: number, bits: number, format = 1): Parts => ['RIFF', [0, 4], 'WAVE', 'fmt ', [16, 4], [format, 2], [2, 2], [rate, 4], [(rate * bits) / 4, 4], [bits / 4, 2], [bits, 2]]
const zeros = (count: number) => '\0'.repeat(count)

test('the rate of a WAV file, also behind another part', () => {
  const [riff, size, wave, ...format] = wav(44100, 16)
  expect(rateOf(riff, size, wave, ...format)).toBe(44100)
  expect(rateOf(riff, size, wave, 'LIST', [3, 4], 'abc\0', ...format)).toBe(44100)
})

/** Without its checksums, but for the one of each frame's header, which is the one that is looked at. */
function flac(said: number, ...frames: Parts[]): Parts {
  // 44.1 kHz, 2 channels, 16 bit.
  return ['fLaC', [34, 4, true], [4096, 2], [4096, 2], zeros(6), [(44100 << 12) | (1 << 9) | (15 << 4), 4, true], [said, 4, true], zeros(16), ...frames.flat()]
}
/** A frame of 65,535 times silence in stereo: all of its 13 bytes. */
const silence: Parts = [[0xfff8, 2, true], [0x79, 1], [0x18, 1], [0, 1], [0xfffe, 2, true], [0x25, 1], '\0\0\0\0\0\0\0\0']

test('the rate and the length of a FLAC file', () => {
  expect(rateOf('fLaC', [34, 4, true], [4096, 2], [4096, 2], zeros(2), zeros(4), [(96000 << 12) | 0xfff, 4, true], [0, 4])).toBe(96000)
  expect(valuesOf(...flac(1000))).toBe(2000)
})

test('the rate of Ogg files: Vorbis has its own, Opus is always 48 kHz', () => {
  const page = 'OggS'.padEnd(26, '\0') + '\x01\x1e'
  expect(rateOf(page, '\x01vorbis', [0, 4], '\x02', [32000, 4], zeros(20))).toBe(32000)
  expect(rateOf(page, 'OpusHead', '\x01\x02', [0, 2], [44100, 4], zeros(20))).toBe(48000)
})

test('the rate of an AIFF file, which is a number of 80 bits', () => {
  const aiff = (kind: string, more = '') => ['FORM', [0, 4], kind, 'COMM', [18, 4, true], [2, 2, true], [1000, 4, true], [24, 2, true], [0x400e, 2, true], [44100 * 2 ** 16, 4, true], [0, 4], more] as Parts
  expect(rateOf(...aiff('AIFF'))).toBe(44100)
  expect(valuesOf(...aiff('AIFF'), zeros(3000 - 38))).toBe(1000)
  expect(valuesOf(...aiff('AIFC', 'sowt'), zeros(3000 - 42))).toBe(1000)
})

test('other files and broken ones have no rate', () => {
  for (const parts of [[], ['RIFF'], ['RIFF', zeros(4), 'WAVEfmt '], ['RIFF', zeros(4), 'WAVEfmt ', zeros(9)], ['fLaC'], ['OggS'], ['OggS\0'.padEnd(27, '\0')], ['FORM', zeros(4), 'AIFFCOMM'], ['ID3 and more']]) expect(rateOf(...parts)).toBeUndefined()
  // A part that says it is as long as can be.
  expect(rateOf('RIFF', [0, 4], 'WAVE', 'junk', [0xffffffff, 4], 'fmt ')).toBeUndefined()
})

test('a WAV file of nothing but empty parts is given up after some of them (rule I4)', () => {
  const [riff, size, wave, ...format] = wav(44100, 16)
  expect(rateOf(riff, size, wave, zeros(8 * 30), ...format)).toBe(44100)
  expect(rateOf(riff, size, wave, zeros(8 * 1000), ...format)).toBeUndefined()
})

test('a file is decoded at its own rate, as far as browsers do that and it can be heard', () => {
  expect([1, 11025, 44100, 96000].map((rate) => readSoundFile(bytesOf(...wav(rate, 16))).decodedAt)).toEqual([8000, 11025, 44100, 48000])
  expect(readSoundFile(bytesOf('?')).decodedAt).toBe(44100)
})

test('how much a WAV file becomes is told by its bytes, whatever its parts say (rule I4)', () => {
  expect(valuesOf(...wav(44100, 16), zeros(964))).toBe(500)
  expect(valuesOf(...wav(44100, 24), zeros(864))).toBe(300)
  // Stretched to the lowest rate that there is.
  expect(valuesOf(...wav(1, 16), zeros(964))).toBe(500 * 8000)
  // MP3 in a WAV file, one frame of it.
  expect(valuesOf(...wav(44100, 16, 0x55), '\xff\xfb\x90\0')).toBe((2 * 1152 * 48000) / 44100)
})

test('the frames of a FLAC file are counted, since browsers do not go by its header (rule I4)', () => {
  for (const said of [0, 1000]) expect(valuesOf(...flac(said, silence, silence, silence))).toBe(3 * 65535 * 2)
  expect(valuesOf(...flac(1000, silence))).toBe(65535 * 2)
  // Behind something else.
  expect(valuesOf('ID3', zeros(7), ...flac(1000, silence))).toBeGreaterThanOrEqual(65535 * 2)
})

/** A page of Ogg with these packets of less than 255 bytes. */
const oggPage = (flags: number, ...packets: string[]): Parts => ['OggS\0', [flags, 1], zeros(20), [packets.length, 1], ...packets.map(({ length }): [number, 1] => [length, 1]), ...packets]

test('the packets of an Ogg file are counted, since browsers do not go by its last place (rule I4)', () => {
  const vorbis = `\x01vorbis${zeros(4)}\x02\x44\xac${zeros(14)}\xb8\x01`
  // Blocks of 2048, of which each adds a half. The header is a packet as well.
  expect(valuesOf(...oggPage(2, vorbis), ...oggPage(0, 'a', 'b', 'c'), ...oggPage(4, 'd'))).toBe(5 * 1024 * 2)
  const opus = `OpusHead\x01\x01${zeros(9)}`
  // 20 ms, 3 times 20 ms, and the longest there is.
  expect(valuesOf(...oggPage(2, opus), ...oggPage(0, '\xf8', '\xfb\x03', '\xfb\x3f')) - valuesOf(...oggPage(2, opus))).toBe((1 + 3 + 6) * 960)
  // One that is broken and has another in it.
  expect(valuesOf(...oggPage(2, vorbis), 'OggS\0', zeros(21), [1, 1], [200, 1], ...oggPage(0, 'a', 'b', 'c'))).toBeGreaterThanOrEqual(5 * 1024 * 2)
})

test('a WAV or AIFF file that does not say what is in it is refused (rule I4)', () => {
  const [riff, size, wave, ...format] = wav(44100, 16)
  expect(valuesOf(riff, size, wave, zeros(8 * 1000), ...format)).toBe(Infinity)
  expect(valuesOf(riff, size, wave, zeros(1000))).toBe(Infinity)
  expect(valuesOf('FORM', [0, 4], 'AIFF', zeros(1000))).toBe(Infinity)
})

test('a WAV file cannot say that its values are larger than there are (rule I4)', () => {
  const values = (format: number, bits: number) => valuesOf(...wav(44100, bits, format), zeros(964))
  // A-law and µ-law have a byte for each.
  for (const format of [6, 7]) expect(values(format, 64)).toBe(1000)
  expect([8, 16, 24, 32, 64, 12].map((bits) => values(1, bits))).toEqual([1000, 500, 1000 / 3, 250, 1000, 1000])
  expect([32, 64, 16].map((bits) => values(3, bits))).toEqual([250, 125, 1000])
  // IMA ADPCM has two in a byte.
  expect(values(17, 4)).toBe(2000)
})

test('something that looks like a frame does not make an unknown file a known one (rule I4)', () => {
  const frame = '\xff\xfb\x90\0'
  expect(valuesOf('caff', frame, zeros(992))).toBe(64000)
  expect(valuesOf(...wav(44100, 16, 0xff), frame, zeros(960))).toBe(64000)
  // Behind a tag with a picture. Its length is written in 7 bits a byte.
  const tag: Parts = ['ID3\x03\0\0\0\0', [1, 1], [2, 1], zeros(130)]
  expect(valuesOf(...tag, frame, zeros(860))).toBeCloseTo((2 * 1152 * 48000) / 44100)
  expect(valuesOf(...tag, zeros(4), frame, zeros(856))).toBe(1004 * 64)
})

/** An MP4 file of 100 pieces, with this for what is in them. */
const mp4 = (...entry: Parts): Parts => [zeros(4), 'ftypM4A ', zeros(20), ...entry, zeros(20), 'stsz', zeros(8), [100, 4, true]]
/** AAC with these numbers for its rate, its channels and its kind. `more` is put into the lengths, as some encoders do. */
const aac = (rate: number, channels: number, { more = '', kind = 2, flags = 0, stream = 0x40 } = {}): Parts => ['esds', zeros(4), [3, 1], more, [25, 1], zeros(2), [flags, 1], [4, 1], more, [17, 1], [stream, 1], zeros(12), [5, 1], more, [2, 1], [(kind << 11) | (rate << 7) | (channels << 3), 2, true]]
const aifc = (kind: string, bits: number): Parts => ['FORM', [0, 4], 'AIFCCOMM', [22, 4, true], [2, 2, true], [1000, 4, true], [bits, 2, true], [0x400e, 2, true], [44100 * 2 ** 16, 4, true], [0, 4], kind, zeros(100)]

test.each<[string, Parts]>([
  ['AIFC of a compressed kind', aifc('ima4', 16)],
  ['AIFC of a size its kind does not have', aifc('fl32', 64)],
  ['AIFC of no size', aifc('NONE', 0)],
  ['MP4 without a word on what is in it', mp4('mp4a')],
  ['MP4 with a broken description', mp4('esds', zeros(4), 'broken')],
  ['AAC with more fields', mp4(...aac(3, 2, { flags: 0x80 }))],
  ['AAC of another kind', mp4(...aac(3, 2, { kind: 42 }))],
  ['MP3 described as AAC', mp4(...aac(3, 2, { stream: 0x6b }))],
  ['MP3 in MP4', mp4('.mp3', ...aac(3, 2))],
  ['AAC with a rate that is written out', mp4(...aac(15, 2))],
  ['AAC with a rate that there is not', mp4(...aac(13, 2))],
  ['AAC with open channels', mp4(...aac(3, 0))],
])('what does not say plainly how long it gets is refused: %s (rule I4)', (_, parts) => {
  expect(valuesOf(...parts)).toBe(Infinity)
})

test('the frames of MP3, AAC and MP4 files are counted (rule I4)', () => {
  expect(valuesOf('ID3', zeros(7), '\xff\xfb\x90\0', zeros(400), '\xff\xfb\x90\0')).toBeCloseTo((2 * 2 * 1152 * 48000) / 44100)
  expect(valuesOf('\xff\xf1\x50\x80\0\0\0', zeros(30), '\xff\xf1\x50\x80\0\0\0')).toBeCloseTo((2 * 2 * 1024 * 48000) / 44100)
  expect(valuesOf(...mp4(...aac(3, 2)))).toBe(100 * 1024 * 2)
  expect(valuesOf(...mp4(...aac(3, 2, { more: '\x80\x80\x80' })))).toBe(100 * 1024 * 2)
  expect(valuesOf(...mp4(...aac(3, 6)))).toBe(100 * 1024 * 6)
  // 8 kHz, which gets 6 times as long.
  expect(valuesOf(...mp4(...aac(11, 2)))).toBe(100 * 1024 * 2 * 6)
  expect(valuesOf(...mp4('Opus'))).toBe(100 * 5760 * 8)
  // AAC on its own at 48 kHz, where channels are not told.
  expect(valuesOf('\xff\xf1\x4c\0\0\0\0')).toBe(1024 * 8)
})

test('a file that is too large for a sound is not read (rule I4)', async () => {
  const read = vi.fn(async () => bytesOf('sound'))
  expect(await contentOf({ name: 'long.wav', size: 128_000_000, read })).toEqual({ kind: 'encoded', bytes: bytesOf('sound') })
  expect(await refusal(contentOf({ name: 'long.wav', size: 128_000_001, read }))).toBe('“long.wav” is too large for a sound.')
  expect(read).toHaveBeenCalledOnce()
})

test('a file whose length cannot be told may only be small (rule I4)', () => {
  expect(valuesOf('caff', zeros(996))).toBe(64000)
  expect(valuesOf('\x1aE\xdf\xa3 webm')).toBe(Infinity)
})
