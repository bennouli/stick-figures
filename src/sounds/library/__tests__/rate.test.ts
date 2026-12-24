import { expect, test } from 'vitest'
import { rateOf } from '../rate'

/** Bytes from text and from numbers, each as [value, how many bytes, highest first]. */
function bytesOf(...parts: (string | [value: number, size: 2 | 4, isBigEndian?: boolean])[]): ArrayBuffer {
  return Uint8Array.from(
    parts.flatMap((part) => {
      if (typeof part === 'string') return [...part].map((letter) => letter.charCodeAt(0))
      const [value, size, isBigEndian] = part
      const bytes = Array.from({ length: size }, (_, index) => (value >>> (8 * index)) & 0xff)
      return isBigEndian ? bytes.reverse() : bytes
    }),
  ).buffer
}

test('the rate of a WAV file, also behind another part', () => {
  const format = ['fmt ', [16, 4], [1, 2], [2, 2], [44100, 4], [176400, 4], [4, 2], [16, 2]] as const
  expect(rateOf(bytesOf('RIFF', [0, 4], 'WAVE', ...format.map((part) => part as string)))).toBe(44100)
  expect(rateOf(bytesOf('RIFF', [0, 4], 'WAVE', 'LIST', [3, 4], 'abc\0', ...format.map((part) => part as string)))).toBe(44100)
})

test('the rate of a FLAC file', () => {
  expect(rateOf(bytesOf('fLaC', [34, 4, true], [4096, 2], [4096, 2], [0, 2], [0, 4], [(96000 << 12) | 0xfff, 4, true]))).toBe(96000)
})

test('the rate of Ogg files: Vorbis has its own, Opus is always 48 kHz', () => {
  const page = 'OggS'.padEnd(28, '\0')
  expect(rateOf(bytesOf(page, '\x01vorbis', [0, 4], '\x02', [32000, 4]))).toBe(32000)
  expect(rateOf(bytesOf(page, 'OpusHead', '\x01\x02', [0, 2], [44100, 4]))).toBe(48000)
})

test('other files and broken ones have no rate', () => {
  for (const bytes of [bytesOf(), bytesOf('RIFF'), bytesOf('RIFF', [0, 4], 'WAVE', 'fmt '), bytesOf('fLaC'), bytesOf('OggS'), bytesOf('ID3 and more')]) expect(rateOf(bytes)).toBeUndefined()
  // A part that says it is as long as can be.
  expect(rateOf(bytesOf('RIFF', [0, 4], 'WAVE', 'junk', [0xffffffff, 4], 'fmt '))).toBeUndefined()
})
