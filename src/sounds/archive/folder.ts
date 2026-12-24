/** Paths in a library, and finding its files by them. */

import type { LibraryFile } from './files'

/** The sound files and texts of a library, found by the paths that its programs write. */
export interface Folder {
  /**
   * The path in the library that a path in a program means, as it is seen from the folder of the program. null: it
   * leads out of the library.
   */
  resolve(from: string, path: string): string | null
  /** The file there. Case plays no part where there is no exact match: many libraries were made on Windows. */
  find(path: string): LibraryFile | undefined
}

const alike = (path: string) => path.normalize('NFC').toLowerCase()

export function folderOf(files: LibraryFile[]): Folder {
  const exact = new Map(files.map((file) => [file.name, file]))
  const loose = new Map(files.map((file) => [alike(file.name), file]))
  return {
    resolve(from, path) {
      const written = path.trim().replaceAll('\\', '/')
      if (written.startsWith('/') || /^[a-z]:/i.test(written)) return null
      const steps = from === '' ? [] : from.split('/')
      for (const step of written.split('/')) {
        if (step === '..') {
          if (steps.length === 0) return null
          steps.pop()
        } else if (step !== '' && step !== '.') steps.push(step)
      }
      return steps.join('/')
    },
    find: (path) => exact.get(path) ?? loose.get(alike(path)),
  }
}

export const directoryOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
export const fileNameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
