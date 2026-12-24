import { checkCount, fileOf, type LibraryFile, startOf, UnusableFile } from './files'
import { isTar, readTar, ungzipped } from './tar'
import { readZip } from './zip'

/** What the user chose: its name, and the files in it. */
export interface Chosen {
  name: string
  files: LibraryFile[]
}

const beginsWith = (start: Uint8Array, ...bytes: number[]) => bytes.every((byte, index) => start[index] === byte)

/** Archives that the browser cannot unpack, by how they begin. */
const FOREIGN: [name: string, ...start: number[]][] = [
  ['RAR', 0x52, 0x61, 0x72, 0x21],
  ['7z', 0x37, 0x7a, 0xbc, 0xaf],
  ['xz', 0xfd, 0x37, 0x7a, 0x58],
  ['bzip2', 0x42, 0x5a, 0x68],
]

/**
 * Opens what the user chose: the files of a folder, or one file. An archive is known by its content, since a kit of
 * Hydrogen and a zip can have any name (rule I1). Nothing in it is read yet, but one that is packed as a whole is unpacked.
 */
export async function openChosen(chosen: File[], signal?: AbortSignal): Promise<Chosen> {
  if (chosen.length === 0) throw new UnusableFile('There are no files in the folder.')
  // A browser that has no choice of folders lets the user choose files instead, and they have no folder.
  const folder = chosen[0].webkitRelativePath?.split('/')[0]
  if (folder || chosen.length > 1) {
    checkCount(chosen.length)
    return { name: folder || chosen[0].name, files: chosen.map((file) => fileOf(file, file.webkitRelativePath || file.name)) }
  }

  const [file] = chosen
  const name = file.name.replace(/(\.tar)?\.[a-z0-9]*[a-z][a-z0-9]*$/i, '') || file.name
  const whole = fileOf(file, file.name)
  const start = await startOf(whole, 512)
  const foreign = FOREIGN.find(([, ...bytes]) => beginsWith(start, ...bytes))
  if (foreign) throw new UnusableFile(`This is a ${foreign[0]} file, which cannot be opened here. Unpack it and choose the folder, or pack it as a zip.`)
  if (beginsWith(start, 0x50, 0x4b)) return { name, files: await readZip(file) }
  if (beginsWith(start, 0x1f, 0x8b)) return { name, files: await readTar(await ungzipped(file, signal), signal) }
  return { name, files: isTar(start) ? await readTar(file, signal) : [whole] }
}
