import { expect, test } from 'vitest'
import { refusal, zipOf } from '@/test/zip'
import { readZip } from '../zip'

const text = async (file: { read(): Promise<ArrayBuffer> }) => new TextDecoder().decode(await file.read())

/** Reads the first file of a zip. */
const readFirst = async (zip: Blob) => (await readZip(zip))[0].read()

const LONG = 'kick snare '.repeat(20_000)

test('stored and compressed files are read as they were packed', async () => {
  const files = await readZip(await zipOf([{ name: 'a.txt', content: 'stored' }, { name: 'drums/b.txt', content: LONG, deflate: true }, { name: 'empty', content: '' }]))

  expect(files.map(({ name, size }) => [name, size])).toEqual([['a.txt', 6], ['drums/b.txt', LONG.length], ['empty', 0]])
  expect(await Promise.all(files.map(text))).toEqual(['stored', LONG, ''])
})

test('only the parts that are needed are read from the file', async () => {
  const zip = await zipOf([{ name: 'big', content: 'x'.repeat(300_000) }, { name: 'small', content: 'here' }])
  const read: number[] = []
  const slice = zip.slice.bind(zip)
  zip.slice = (from = 0, to = zip.size) => {
    read.push(to - from)
    return slice(from, to)
  }
  zip.arrayBuffer = () => Promise.reject(new Error('read whole'))

  const [, small] = await readZip(zip)
  expect(await text(small)).toBe('here')
  expect(read.reduce((sum, size) => sum + size)).toBeLessThan(70_000)
})

test('a zip with a comment, or with something in front of it, is read all the same', async () => {
  const comment = 'The mark of the end, PK\x05\x06, can be in a comment too.'
  expect(await text((await readZip(await zipOf([{ name: 'a', content: 'one' }], { comment })))[0])).toBe('one')
  expect(await text((await readZip(await zipOf([{ name: 'a', content: 'one' }], { before: '#!/bin/sh unpack me' })))[0])).toBe('one')
})

test('an empty zip has no files', async () => {
  expect(await readZip(await zipOf([]))).toEqual([])
})

test('folders and what macOS adds are not files of the library', async () => {
  const files = await readZip(await zipOf([{ name: 'big/', content: '' }, { name: 'big/kick.wav', content: 'k' }, { name: '__MACOSX/big/._kick.wav', content: 'm' }]))
  expect(files.map(({ name }) => name)).toEqual(['big/kick.wav'])
})

test('names are read as UTF-8, or in the code page of old zips where they are not', async () => {
  const names = async (name: string | Uint8Array<ArrayBuffer>) => (await readZip(await zipOf([{ name, content: '' }]))).map((file) => file.name)
  expect(await names('Becken/große.wav')).toEqual(['Becken/große.wav'])
  expect(await names(new TextEncoder().encode('große.wav'))).toEqual(['große.wav'])
  expect(await names(new Uint8Array([0x81, 0x62, 0x84, 0x2e]))).toEqual(['übä.'])
})

test('names are given with / between folders and without steps that lead nowhere', async () => {
  const files = await readZip(await zipOf([{ name: 'big\\snare\\1.wav', content: '' }, { name: './big//2..wav', content: '' }]))
  expect(files.map(({ name }) => name)).toEqual(['big/snare/1.wav', 'big/2..wav'])
})

test.each(['../kick.wav', 'big/../../kick.wav', '..\\kick.wav', '/etc/kick.wav', '\\kick.wav', 'C:\\kick.wav', 'kick\0.wav', ''])('a zip with a file named %j is refused (rule I4)', async (name) => {
  const zip = await zipOf([{ name: 'fine.wav', content: '' }, { name, content: '' }])
  expect(await refusal(readZip(zip))).toBe('The library has a file with a name that is not safe.')
})

test('a file over 500 MB is refused before it is read (rule I4)', async () => {
  const large = new Blob([])
  Object.defineProperty(large, 'size', { value: 500_000_001 })
  large.slice = () => {
    throw new Error('read')
  }
  expect(await refusal(readZip(large))).toBe('The file is larger than 500 MB.')
})

test('a packed file that says it is over 500 MB is refused when it is read, and the others are not (rule I4)', async () => {
  const [huge, other] = await readZip(await zipOf([{ name: 'huge.wav', content: 'x', deflate: true, says: { size: 500_000_001 } }, { name: 'a', content: 'one' }]))
  expect(await refusal(huge.read())).toBe('“huge.wav” is larger than 500 MB.')
  expect(await text(other)).toBe('one')
})

test('more than 20,000 entries are refused, however many the file says it has (rule I4)', async () => {
  expect(await refusal(readZip(await zipOf([{ name: 'a', content: '' }], { end: { count: 20_001 } })))).toBe('The library has more than 20,000 files.')

  const many = Array.from({ length: 20_001 }, (_, i) => ({ name: String(i), content: '' }))
  expect(await refusal(readZip(await zipOf(many, { end: { count: 1 } })))).toBe('The library has more than 20,000 files.')
})

test('a file that unpacks to more or to less than it says is refused (rule I4)', async () => {
  const unpacks = async (size: number) => refusal(readFirst(await zipOf([{ name: 'a.wav', content: LONG, deflate: true, says: { size } }])))
  expect(await unpacks(1000)).toBe('“a.wav” is broken.')
  expect(await unpacks(LONG.length + 1)).toBe('“a.wav” is broken.')
  expect(await refusal(readFirst(await zipOf([{ name: 'a.wav', content: 'abc', says: { size: 2 } }])))).toBe('“a.wav” is broken.')
})

test('a file that was damaged is refused (rule I4)', async () => {
  const damaged = async (file: Parameters<typeof zipOf>[0][number]) => refusal(readFirst(await zipOf([file])))
  expect(await damaged({ name: 'a.wav', content: 'abc', says: { crc: 1 } })).toBe('“a.wav” is broken.')
  expect(await damaged({ name: 'a.wav', content: 'not deflate at all', says: { method: 8 } })).toBe('“a.wav” is broken.')
  expect(await damaged({ name: 'a.wav', content: LONG, deflate: true, says: { packedSize: 50 } })).toBe('“a.wav” is broken.')
  expect(await damaged({ name: 'a.wav', content: 'abc', says: { offset: 5 } })).toBe('“a.wav” is broken.')
  expect(await damaged({ name: 'a.wav', content: 'abc', says: { offset: 5_000_000 } })).toBe('“a.wav” is broken.')
  expect(await damaged({ name: 'a.wav', content: 'abc', says: { packedSize: 90_000, size: 90_000 } })).toBe('“a.wav” is broken.')
})

test('what is no zip, or was cut off, is refused (rule I4)', async () => {
  const notAZip = 'This is not a zip file, or it is not complete.'
  const whole = await zipOf([{ name: 'a', content: 'abc' }])
  expect(await refusal(readZip(new Blob(['RIFF....WAVE'])))).toBe(notAZip)
  expect(await refusal(readZip(new Blob([])))).toBe(notAZip)
  expect(await refusal(readZip(whole.slice(0, whole.size - 5)))).toBe(notAZip)
})

test('a list of files that is not where the file says, or not what it says, is refused (rule I4)', async () => {
  const says = async (end: { count?: number; size?: number; offset?: number }) => refusal(readZip(await zipOf([{ name: 'a', content: 'abc' }], { end })))
  const broken = 'The zip file is broken.'
  expect(await says({ offset: 100_000 })).toBe(broken)
  expect(await says({ size: 100_000 })).toBe(broken)
  expect(await says({ size: 20 })).toBe(broken)
  expect(await says({ count: 2 })).toBe(broken)
})

test('what the reader does not know is refused, and the user is told what it is (rule I4)', async () => {
  const large = 'The zip file is in the format for very large files (zip64), which cannot be read here.'
  expect(await refusal(readZip(await zipOf([{ name: 'a', content: '' }], { end: { offset: 0xffffffff } })))).toBe(large)
  expect(await refusal(readZip(await zipOf([{ name: 'a', content: '' }], { end: { count: 0xffff } })))).toBe(large)
  expect(await refusal(readZip(await zipOf([{ name: 'a', content: '', says: { size: 0xffffffff } }])))).toBe(large)

  expect(await refusal(readFirst(await zipOf([{ name: 'a.wav', content: 'abc', says: { flags: 1 } }])))).toBe('“a.wav” is protected with a password.')
  expect(await refusal(readFirst(await zipOf([{ name: 'a.wav', content: 'abc', says: { method: 14 } }])))).toBe('“a.wav” is compressed in a way that cannot be read here.')
})

test('a file that can no longer be read from the disk is refused', async () => {
  const gone = await zipOf([{ name: 'a', content: 'abc' }])
  gone.slice = () => ({ arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotReadableError')) }) as unknown as Blob
  expect(await refusal(readZip(gone))).toBe('The file could not be read. It may have been moved or changed.')
})
