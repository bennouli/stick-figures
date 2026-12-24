/**
 * What every way into a sample library has in common, whether it is an archive or a folder: a list of files that are
 * read one at a time, and what is refused before anything is read (rule I4).
 */

export interface LibraryFile {
  /** Its path in the library, with `/` between folders. */
  name: string
  /** Its size unpacked, in bytes. */
  size: number
  read(): Promise<ArrayBuffer>
}

/** A file that cannot be used. The message is a sentence for the user. */
export class UnusableFile extends Error {
  override readonly name = 'UnusableFile'
}

/** The largest file that is read, both as it was chosen and unpacked. */
export const MOST_BYTES = 500_000_000
/** The most files a library may have. */
export const MOST_FILES = 20_000

export function checkSize(size: number, name?: string): void {
  if (size > MOST_BYTES) throw new UnusableFile(`${name ? `“${name}”` : 'The file'} is larger than 500 MB.`)
}

export function checkCount(count: number): void {
  if (count > MOST_FILES) throw new UnusableFile('The library has more than 20,000 files.')
}

/**
 * The name of a file as the app uses it. A library is no place to point outside of itself: a name that begins at the
 * top of a disk or goes up with `..` is refused, and with it the library.
 */
export function checkedName(name: string): string {
  // Some Windows programs write `\` between folders.
  const path = name.replaceAll('\\', '/')
  const steps = path.split('/')
  if (path === '' || path.includes('\0') || path.startsWith('/') || /^[a-z]:/i.test(path) || steps.includes('..')) {
    throw new UnusableFile('The library has a file with a name that is not safe.')
  }
  // A folder keeps the `/` at its end, which is what tells it from a file.
  return steps.filter((step, index) => step !== '.' && (step !== '' || index === steps.length - 1)).join('/')
}
