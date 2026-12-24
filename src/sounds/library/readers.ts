import { type LibraryFile, startOf, UnusableFile } from '../archive/files'
import { hydrogen } from './hydrogen'
import type { Library } from './library'
import { sf2 } from './sf2'
import { sfz } from './sfz'
import { wav } from './wav'

export { startOf }

/** Reads one format. It is given all the files of what the user chose: of an archive, of a folder, or the one file. */
export interface LibraryReader {
  /** Whether these are files of its format, from their names and first bytes. */
  canRead(files: LibraryFile[], signal?: AbortSignal): Promise<boolean>
  /** What the user can choose from, the likeliest first (rule I2). Most libraries have one. It fails with the signal's reason. */
  programs(files: LibraryFile[], signal?: AbortSignal): Promise<Program[]>
}

/** One playable set of sounds in a library: a program of SFZ, a preset of SF2. */
export interface Program {
  /** Empty when nothing in the library has a name for it, as in a zip of sound files. Its library has the same one. */
  name: string
  read(signal?: AbortSignal): Promise<Library>
}

/**
 * Every format that can be imported. The first reader that can read the files gets them, so one that takes any sound
 * file comes last.
 */
export const READERS: LibraryReader[] = [sfz, sf2, hydrogen, wav]

/** The programs in the files that the user chose. */
export async function programsIn(files: LibraryFile[], readers = READERS, signal?: AbortSignal): Promise<Program[]> {
  for (const reader of readers) {
    signal?.throwIfAborted()
    if (!(await reader.canRead(files, signal))) continue
    const programs = await reader.programs(files, signal)
    if (programs.length > 0) return programs
  }
  throw new UnusableFile('No sounds were found in a format that can be read here.')
}
