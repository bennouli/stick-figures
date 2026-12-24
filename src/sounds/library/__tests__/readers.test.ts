import { expect, test } from 'vitest'
import { libraryOf } from '@/test/library'
import { refusal } from '@/test/zip'
import { fileOf, type LibraryFile } from '../../archive/files'
import { type LibraryReader, programsIn, startOf } from '../readers'

const program = (name: string) => ({ name, read: async () => libraryOf([]) })
/** A reader for files with this ending. */
const readerOf = (ending: string, ...programs: string[]): LibraryReader => ({
  canRead: async (files) => files.some(({ name }) => name.endsWith(ending)),
  programs: async () => programs.map(program),
})
const files = (...names: string[]) => names.map((name) => fileOf(new Blob(['content']), name))
const namesOf = async (chosen: LibraryFile[], ...readers: LibraryReader[]) => (await programsIn(chosen, readers)).map(({ name }) => name)

test('the first reader that knows the files gives the programs to choose from (rule I2)', async () => {
  const readers = [readerOf('.sfz', 'Full', 'Small'), readerOf('.wav', 'Files')]
  expect(await namesOf(files('kit/full.sfz', 'kit/snare.wav'), ...readers)).toEqual(['Full', 'Small'])
  expect(await namesOf(files('snare.wav'), ...readers)).toEqual(['Files'])
})

test('a reader that finds no program leaves the files to the next one', async () => {
  expect(await namesOf(files('empty.sfz', 'snare.wav'), readerOf('.sfz'), readerOf('.wav', 'Files'))).toEqual(['Files'])
})

test('files that no reader knows are refused with a sentence', async () => {
  expect(await refusal(programsIn(files('letter.txt'), [readerOf('.sfz', 'Full')]))).toBe('No sounds were found in a format that can be read here.')
  expect(await refusal(programsIn([], []))).toMatch(/No sounds/)
})

/** A file that counts how often it is read, and gives up the reading of them all with the third time. */
function cancelledAtThird() {
  const cancelling = new AbortController()
  let reads = 0
  const counted = (file: LibraryFile): LibraryFile => {
    const count = <T>(reading: Promise<T>) => {
      if (++reads === 3) cancelling.abort()
      return reading
    }
    return { ...file, read: () => count(file.read()), slice: (from, to) => count(file.slice!(from, to)) }
  }
  return { signal: cancelling.signal, counted, reads: () => reads }
}

test.each([
  ['SFZ', (index: number) => fileOf(new Blob(['<region> key=36 sample=kick.wav']), `${index}.sfz`)],
  ['Hydrogen', (index: number) => fileOf(new Blob(['<drumkit_info/>']), `${index}/drumkit.xml`)],
  ['SF2', (index: number) => fileOf(new Blob(['RIFF    sfbk']), `${index}.sf2`)],
])('nothing more is read of a library in %s when it is cancelled (rule I8)', async (_, fileFor) => {
  const { signal, counted, reads } = cancelledAtThird()
  const many = Array.from({ length: 40 }, (_, index) => counted(fileFor(index)))
  await expect(programsIn([...many, ...files('kick.wav')], undefined, signal)).rejects.toThrow(/abort/i)
  expect(reads()).toBeLessThanOrEqual(4)
})

test('a program that is being read can be cancelled as well (rule I8)', async () => {
  const [program] = await programsIn([fileOf(new Blob(['<region> key=36 sample=kick.wav']), 'kit.sfz'), ...files('kick.wav')])
  await expect(program.read(AbortSignal.abort())).rejects.toThrow(/abort/i)
})

test('the first bytes of a file, read alone where that is possible', async () => {
  const text = async (file: LibraryFile) => new TextDecoder().decode(await startOf(file, 4))
  const [open] = files('bank.sf2')
  expect(await text({ ...open, read: () => Promise.reject(new Error('read whole')) })).toBe('cont')
  const { slice: _slice, ...packed } = open
  expect(await text(packed)).toBe('cont')
})
