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

test('the first bytes of a file, read alone where that is possible', async () => {
  const text = async (file: LibraryFile) => new TextDecoder().decode(await startOf(file, 4))
  const [open] = files('bank.sf2')
  expect(await text({ ...open, read: () => Promise.reject(new Error('read whole')) })).toBe('cont')
  const { slice: _slice, ...packed } = open
  expect(await text(packed)).toBe('cont')
})
