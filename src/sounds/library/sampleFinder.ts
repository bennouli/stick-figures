import { quoted, UnusableFile } from '../archive/files'
import type { Folder } from '../archive/folder'
import type { Library } from './library'
import { contentOf } from './soundFile'

/**
 * Finds the sound files that a program names, seen from the folder `from`. `otherSpelling` gives another way to read a
 * name, for when there is no file of the first.
 */
export function sampleFinder(folder: Folder, from: string, otherSpelling: (written: string) => string | null = () => null) {
  const keys = new Map<string, string>()
  let isAnyThere = false

  const find = (written: string | null) => {
    const path = written === null ? null : folder.resolve(from, written)
    return path === null ? undefined : folder.find(path)
  }
  return {
    /** The key of a sample: the path of its file. One that is not there keeps the path where it should be, for the user to see. */
    keyOf(written: string): string {
      const known = keys.get(written)
      if (known !== undefined) return known
      const file = find(written) ?? find(otherSpelling(written))
      if (file) isAnyThere = true
      const key = file?.name ?? folder.resolve(from, written) ?? written
      keys.set(written, key)
      return key
    },
    isAnyThere: () => isAnyThere,
    /** Reads a sample by its key, as `Library.sample` does. */
    sample: (async (key) => {
      const file = folder.find(key)
      if (!file) throw new UnusableFile(`${quoted(key)} is not in the library.`)
      return contentOf(file)
    }) satisfies Library['sample'],
  }
}
