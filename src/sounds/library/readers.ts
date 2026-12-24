import { type LibraryFile, UnusableFile } from '../archive/files'
import type { Library } from './library'
import { sfz } from './sfz'

/** Reads one format. It is given all the files of what the user chose: of an archive, of a folder, or the one file. */
export interface LibraryReader {
  /** Whether these are files of its format, from their names and first bytes. */
  canRead(files: LibraryFile[]): Promise<boolean>
  /** What the user can choose from, the likeliest first (rule I2). Most libraries have one. */
  programs(files: LibraryFile[]): Promise<Program[]>
}

/** One playable set of sounds in a library: a program of SFZ, a preset of SF2. */
export interface Program {
  name: string
  read(): Promise<Library>
}

/**
 * Every format that can be imported. The first reader that can read the files gets them, so one that takes any sound
 * file comes last.
 */
export const READERS: LibraryReader[] = [sfz]

/** The programs in the files that the user chose. */
export async function programsIn(files: LibraryFile[], readers = READERS): Promise<Program[]> {
  for (const reader of readers) {
    if (!(await reader.canRead(files))) continue
    const programs = await reader.programs(files)
    if (programs.length > 0) return programs
  }
  throw new UnusableFile('No sounds were found in a format that can be read here.')
}

/** The first bytes of a file, which tell its format. */
export async function startOf(file: LibraryFile, bytes: number): Promise<Uint8Array> {
  const start = file.slice ? await file.slice(0, bytes) : await file.read()
  return new Uint8Array(start).subarray(0, bytes)
}
