import { afterEach, expect, test, vi } from 'vitest'
import { cancelImport, importFiles, importing, importProgram } from '../importing'

afterEach(cancelImport)

/** The files of a folder with this many programs, and how often one of them was read. */
function folderOf(programs: number) {
  const reads = vi.fn()
  const files = [
    ...Array.from({ length: programs }, (_, index) => new File(['<region> key=36 sample=kick.wav\n<region> key=38 sample=snare.wav'], `${index}.sfz`)),
    ...['kick.wav', 'snare.wav'].map((name) => new File([name], name)),
  ]
  for (const file of files) {
    Object.defineProperty(file, 'webkitRelativePath', { value: `Kits/${file.name}` })
    const read = file.arrayBuffer.bind(file)
    file.arrayBuffer = () => {
      reads()
      return read()
    }
  }
  return { files, reads }
}

test('an import that is cancelled while the library is read reads no more of it (rule I8)', async () => {
  const { files, reads } = folderOf(40)
  reads.mockImplementation(() => reads.mock.calls.length === 3 && cancelImport())
  await importFiles(files)
  expect(importing()).toEqual({ step: 'none' })
  expect(reads.mock.calls.length).toBeLessThanOrEqual(4)
})

test('a program that is cancelled while it is read does not come up (rule I8)', async () => {
  await importFiles(folderOf(2).files)
  const now = importing()
  if (now.step !== 'program') throw new Error(now.step)
  const [program] = now.among.programs
  const read = vi.spyOn(program, 'read')
  const reading = importProgram(program)
  const signal = read.mock.calls[0][0]
  cancelImport()
  await reading
  expect(signal?.aborted).toBe(true)
  expect(importing()).toEqual({ step: 'none' })
})
