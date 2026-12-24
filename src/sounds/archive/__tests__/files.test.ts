import { expect, test } from 'vitest'
import { refusal } from '@/test/zip'
import { fileOf, quoted, readableName } from '../files'

const textOf = (bytes: ArrayBuffer) => new TextDecoder().decode(bytes)

test('a file the user chose is read whole or in part', async () => {
  const file = fileOf(new Blob(['0123456789']), 'kit/bank.sf2')
  expect(file).toMatchObject({ name: 'kit/bank.sf2', size: 10 })
  expect(textOf(await file.read())).toBe('0123456789')
  expect(textOf(await file.slice!(2, 5))).toBe('234')
})

test('a file that is too large, has an unsafe name or is gone is refused with a sentence (rule I4)', async () => {
  const large = { size: 500_000_001 } as Blob
  expect(await refusal((async () => fileOf(large, 'bank.sf2'))())).toMatch(/larger than 500 MB/)
  expect(await refusal((async () => fileOf(new Blob(), '../bank.sf2'))())).toMatch(/not safe/)
  const gone = Object.assign(new Blob(), { arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotFoundError')) })
  expect(await refusal(fileOf(gone, 'bank.sf2').read())).toMatch(/“bank.sf2” could not be read/)
})

test('a name is shown with nothing in it that cannot be seen, and only the end of a very long one (rule I4)', () => {
  expect(quoted('Kit/Kick 1.wav')).toBe('“Kit/Kick 1.wav”')
  // These turn the direction of all that comes after them.
  expect(readableName('a\u{202e}gpj\u{2066}.\u{200f}wav\n\0')).toBe('agpj.wav')
  expect(quoted(`${'long/'.repeat(200_000)}kick.wav`)).toMatch(/^“….{100,130}\/kick\.wav”$/)
})
