import { unpacked, viewOf } from './bytes'
import { checkCount, checkedName, checkSize, fileOf, type LibraryFile, MOST_BYTES, UnusableFile } from './files'

/** Everything in a tar begins at a multiple of this, and each file has a header of this size in front of it. */
const BLOCK = 512
/** The longest name, and the longest list of what else is known of a file, that is read. Honest ones are far shorter. */
const MOST_NAME_BYTES = 64 * 1024
/** So much is unpacked before it is handed to the browser, which need not keep it in memory. */
const PART_BYTES = 8_000_000

const broken = () => new UnusableFile('The file is broken, or a part of it is missing.')

/** Whether a file begins as a tar does. A tar has no mark that all of them share, but its first header has a checksum. */
export const isTar = (start: Uint8Array) => start.length >= BLOCK && start[0] !== 0 && hasItsChecksum(start.subarray(0, BLOCK))

/**
 * Reads the list of files in a tar. Each file is read when it is asked for, and also in part.
 *
 * It is not trusted, as a zip is not (rule I4): whatever is wrong with it comes as an `UnusableFile`. A tar that has a
 * link in it is refused, since a link can point anywhere.
 */
export async function readTar(tar: Blob, signal?: AbortSignal): Promise<LibraryFile[]> {
  checkSize(tar.size)
  const files: LibraryFile[] = []
  let count = 0
  /** What headers of their own say of the file that comes after them. */
  let said: { name?: string; size?: number } = {}
  for (let at = 0; at < tar.size; ) {
    signal?.throwIfAborted()
    const header = await blockAt(tar, at)
    // Blocks of zeros are the end. Some programs leave them out.
    if (header.every((byte) => byte === 0)) break
    // Those that only say something of the next file are counted too: they take as long to read.
    checkCount(++count)
    if (!hasItsChecksum(header)) throw broken()
    const kind = String.fromCharCode(header[156])
    const size = kind === 'x' || kind === 'g' || kind === 'L' || kind === 'K' ? numberIn(header) : (said.size ?? numberIn(header))
    const start = at + BLOCK
    if (start + size > tar.size) throw broken()
    at = start + Math.ceil(size / BLOCK) * BLOCK

    if (kind === 'x' || kind === 'L') {
      if (size > MOST_NAME_BYTES) throw broken()
      const content = new Uint8Array((await viewOf(tar.slice(start, start + size))).buffer)
      said = { ...said, ...(kind === 'L' ? { name: textOf(content) } : recordsIn(content)) }
      continue
    }
    // What holds for all files says nothing that is needed here, and the target of a link is refused with the link.
    if (kind === 'g' || kind === 'K') continue
    const name = checkedName(said.name ?? nameIn(header))
    said = {}
    if (kind === '1' || kind === '2') throw new UnusableFile('The file has links to other files in it, which are not followed here.')
    if (kind === '5' || name.endsWith('/')) continue
    // The oldest programs write a 0 for a file.
    if (kind !== '0' && kind !== '\0' && kind !== '7') throw broken()
    files.push(fileOf(tar.slice(start, start + size), name))
  }
  return files
}

/**
 * Unpacks gzip, which has to be read from its start to its end, once. The browser gets what is unpacked as it comes, so
 * that a large one is not in memory whole.
 */
export async function ungzipped(packed: Blob, signal?: AbortSignal): Promise<Blob> {
  checkSize(packed.size)
  const parts: Blob[] = []
  let pieces: Uint8Array<ArrayBuffer>[] = []
  let [waiting, size] = [0, 0]
  for await (const piece of unpacked(packed, 'gzip', broken)) {
    signal?.throwIfAborted()
    size += piece.length
    if (size > MOST_BYTES) throw new UnusableFile('The file is larger than 500 MB when it is unpacked.')
    pieces.push(piece)
    waiting += piece.length
    if (waiting < PART_BYTES) continue
    parts.push(new Blob(pieces))
    pieces = []
    waiting = 0
  }
  return new Blob([...parts, ...pieces])
}

async function blockAt(tar: Blob, at: number): Promise<Uint8Array> {
  const block = new Uint8Array((await viewOf(tar.slice(at, at + BLOCK))).buffer)
  if (block.length < BLOCK) throw broken()
  return block
}

/** The sum of all bytes of the header, those of the sum itself taken for spaces. Some old programs took the bytes for signed ones. */
function hasItsChecksum(header: Uint8Array): boolean {
  const written = octalIn(header.subarray(148, 156))
  let [sum, signed] = [0, 0]
  for (const [index, byte] of header.entries()) {
    const counted = index >= 148 && index < 156 ? 32 : byte
    sum += counted
    signed += counted > 127 ? counted - 256 : counted
  }
  return written !== null && (written === sum || written === signed)
}

/** A number is written in digits from 0 to 7. null: it is not, as one of 8 GB and more, which is never read. */
function octalIn(field: Uint8Array): number | null {
  const digits = /^ *([0-7]+)[ \0]*$/.exec(String.fromCharCode(...field))
  return digits && parseInt(digits[1], 8)
}

function numberIn(header: Uint8Array): number {
  const size = octalIn(header.subarray(124, 136))
  if (size === null) throw broken()
  return size
}

function nameIn(header: Uint8Array): string {
  const name = textOf(header.subarray(0, 100))
  // GNU's own kind of tar has other things where the folders of a long name are. It has a space after the word.
  const hasPrefix = String.fromCharCode(...header.subarray(257, 263)) === 'ustar\0' && header[345] !== 0
  return hasPrefix ? `${textOf(header.subarray(345, 500))}/${name}` : name
}

/** The name and the size in a list of records, each "length key=value" and a line break, its length counted with everything. */
function recordsIn(content: Uint8Array): { name?: string; size?: number } {
  const found: { name?: string; size?: number } = {}
  for (let at = 0; at < content.length; ) {
    const space = content.indexOf(32, at)
    const length = space < 0 ? NaN : Number(textOf(content.subarray(at, space)))
    if (!Number.isInteger(length) || at + length <= space || at + length > content.length) throw broken()
    const record = textOf(content.subarray(space + 1, at + length - 1))
    const [key, value] = [record.slice(0, record.indexOf('=')), record.slice(record.indexOf('=') + 1)]
    if (key === 'path') found.name = value
    if (key === 'size') {
      if (!/^\d+$/.test(value)) throw broken()
      found.size = Number(value)
    }
    at += length
  }
  return found
}

/** Text up to the first 0. */
function textOf(bytes: Uint8Array): string {
  const end = bytes.indexOf(0)
  const text = end < 0 ? bytes : bytes.subarray(0, end)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(text)
  } catch {
    return new TextDecoder('windows-1252').decode(text)
  }
}
