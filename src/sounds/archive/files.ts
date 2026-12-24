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
  /** Reads a part of it, for a file that lies open. One that is packed has none, and is read whole. */
  slice?(from: number, to: number): Promise<ArrayBuffer>
}

/** A file that cannot be used. The message is a sentence for the user. */
export class UnusableFile extends Error {
  override readonly name = 'UnusableFile'
}

/** The most of a name that is shown. Its end says more than its beginning: it is the file, and the folders are before it. */
const MOST_SHOWN = 120

/** A name from a library without what is not seen, which can turn the direction of the text around it. */
export const readableName = (name: string) => name.replace(/[\p{Cc}\p{Bidi_Control}]/gu, '')

/** A name as it is shown to the user. It can be of any length. */
export const shownName = (name: string) => readableName(name.length > MOST_SHOWN ? `…${name.slice(-MOST_SHOWN)}` : name)
/** The same within a sentence. */
export const quoted = (name: string) => `“${shownName(name)}”`

/** The largest file that is read, both as it was chosen and unpacked. */
export const MOST_BYTES = 500_000_000
/** The most files a library may have. */
export const MOST_FILES = 20_000

export function checkSize(size: number, name?: string): void {
  if (size > MOST_BYTES) throw new UnusableFile(`${name ? quoted(name) : 'The file'} is larger than 500 MB.`)
}

export function checkCount(count: number): void {
  if (count > MOST_FILES) throw new UnusableFile('The library has more than 20,000 files.')
}

/** A file that the user chose, alone or in a folder. It is read only when it is asked for. */
export function fileOf(blob: Blob, name: string): LibraryFile {
  checkSize(blob.size, name)
  const read = async (part: Blob) => {
    try {
      return await part.arrayBuffer()
    } catch {
      throw new UnusableFile(`${quoted(name)} could not be read. It may have been moved or changed.`)
    }
  }
  return { name: checkedName(name), size: blob.size, read: () => read(blob), slice: (from, to) => read(blob.slice(from, to)) }
}

/** The first bytes of a file, which tell its format. */
export async function startOf(file: LibraryFile, bytes: number): Promise<Uint8Array> {
  const start = file.slice ? await file.slice(0, bytes) : await file.read()
  return new Uint8Array(start).subarray(0, bytes)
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
