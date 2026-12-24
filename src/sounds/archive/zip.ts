import { checkCount, checkedName, checkSize, type LibraryFile, UnusableFile } from './files'

/** What begins each part of a zip, and how long the part is before its names and comments. */
const FILE = 0x04034b50
const FILE_BYTES = 30
const ENTRY = 0x02014b50
const ENTRY_BYTES = 46
const END = 0x06054b50
const END_BYTES = 22
/** The longest comment there can be behind the end. */
const MOST_COMMENT_BYTES = 0xffff
/** Stand where a number did not fit and is in the zip64 part instead. */
const IN_ZIP64 = 0xffffffff
const COUNT_IN_ZIP64 = 0xffff
/** An honest list of 20,000 files with long names is a few MB. */
const MOST_LIST_BYTES = 32_000_000

const STORED = 0
const DEFLATED = 8

interface Entry {
  name: string
  isEncrypted: boolean
  method: number
  crc: number
  packedSize: number
  size: number
  /** Where its own header begins in the zip. */
  at: number
}

const broken = (name?: string) => new UnusableFile(name === undefined ? 'The zip file is broken.' : `“${name}” is broken.`)
const isZip64 = () => new UnusableFile('The zip file is in the format for very large files (zip64), which cannot be read here.')

/**
 * Reads the list of files in a zip. The zip stays where it is: only its end and the list are read, and each file in it
 * when it is asked for, so a large library is never in memory whole.
 *
 * It is not trusted (rule I4). Whatever is wrong with it comes as an `UnusableFile`. A single file in it that is
 * broken or cannot be read here is found out when that one is read, and the others can still be used.
 */
export async function readZip(zip: Blob): Promise<LibraryFile[]> {
  checkSize(zip.size)
  const { count, start, size, shift } = await readEnd(zip)
  checkCount(count)
  if (size > MOST_LIST_BYTES) throw broken()
  const list = await viewOf(zip.slice(start, start + size))

  const files: LibraryFile[] = []
  let found = 0
  for (let at = 0; at < size; found++) {
    // The count at the end of the zip can be wrong, so what is there is counted too.
    checkCount(found + 1)
    if (at + ENTRY_BYTES > size || list.getUint32(at, true) !== ENTRY) throw broken()
    const nameLength = list.getUint16(at + 28, true)
    const next = at + ENTRY_BYTES + nameLength + list.getUint16(at + 30, true) + list.getUint16(at + 32, true)
    if (next > size) throw broken()
    const [packedSize, unpackedSize, offset] = [20, 24, 42].map((field) => list.getUint32(at + field, true))
    if ([packedSize, unpackedSize, offset].includes(IN_ZIP64)) throw isZip64()
    const entry: Entry = {
      name: checkedName(textOf(new Uint8Array(list.buffer, at + ENTRY_BYTES, nameLength))),
      isEncrypted: (list.getUint16(at + 8, true) & 1) === 1,
      method: list.getUint16(at + 10, true),
      crc: list.getUint32(at + 16, true),
      packedSize,
      size: unpackedSize,
      at: offset + shift,
    }
    // macOS puts a second file beside each one, with the same name after "._", in a folder of its own.
    if (!entry.name.endsWith('/') && !entry.name.startsWith('__MACOSX/')) {
      files.push({ name: entry.name, size: entry.size, read: () => readEntry(zip, entry) })
    }
    at = next
  }
  if (found !== count) throw broken()
  return files
}

async function viewOf(part: Blob): Promise<DataView<ArrayBuffer>> {
  try {
    return new DataView(await part.arrayBuffer())
  } catch {
    throw new UnusableFile('The file could not be read. It may have been moved or changed.')
  }
}

/** Finds the end record, which says where the list of files is. `shift`: how far something in front of the zip moved everything. */
async function readEnd(zip: Blob): Promise<{ count: number; start: number; size: number; shift: number }> {
  const from = Math.max(0, zip.size - END_BYTES - MOST_COMMENT_BYTES)
  const tail = await viewOf(zip.slice(from, zip.size))
  for (let at = tail.byteLength - END_BYTES; at >= 0; at--) {
    // The mark can be in the comment too. What follows it there is hardly ever an end record that fits into the file.
    if (tail.getUint32(at, true) !== END || at + END_BYTES + tail.getUint16(at + 20, true) > tail.byteLength) continue
    const count = tail.getUint16(at + 10, true)
    const size = tail.getUint32(at + 12, true)
    const offset = tail.getUint32(at + 16, true)
    if (count === COUNT_IN_ZIP64 || size === IN_ZIP64 || offset === IN_ZIP64) throw isZip64()
    const start = from + at - size
    // One part of a zip that was split over several files, or a list that would begin before the place it is said to be at.
    if (tail.getUint16(at + 4, true) !== 0 || start < offset) throw broken()
    return { count, start, size, shift: start - offset }
  }
  throw new UnusableFile('This is not a zip file, or it is not complete.')
}

async function readEntry(zip: Blob, { name, isEncrypted, method, crc, packedSize, size, at }: Entry): Promise<ArrayBuffer> {
  checkSize(size, name)
  if (isEncrypted) throw new UnusableFile(`“${name}” is protected with a password.`)
  if (method !== STORED && method !== DEFLATED) throw new UnusableFile(`“${name}” is compressed in a way that cannot be read here.`)

  // The file's own header repeats what the list says, but its name and extra part can have another length.
  const header = await viewOf(zip.slice(at, at + FILE_BYTES))
  if (header.byteLength < FILE_BYTES || header.getUint32(0, true) !== FILE) throw broken(name)
  const start = at + FILE_BYTES + header.getUint16(26, true) + header.getUint16(28, true)
  if (start + packedSize > zip.size || (method === STORED && packedSize !== size)) throw broken(name)
  const packed = zip.slice(start, start + packedSize)

  const content = method === STORED ? new Uint8Array((await viewOf(packed)).buffer) : await inflated(packed, size, name)
  if (content.length !== size || crc32(content) !== crc) throw broken(name)
  return content.buffer
}

/**
 * How much is unpacked at a time. It becomes at most about a thousand times as much, so a file made to fill the memory
 * is noticed long before it does.
 */
const PIECE = 64 * 1024

/** Unpacks deflate, and stops as soon as more comes out than `size`. */
async function inflated(packed: Blob, size: number, name: string): Promise<Uint8Array<ArrayBuffer>> {
  const { readable, writable } = new DecompressionStream('deflate-raw')
  const reader = readable.getReader()
  const writer = writable.getWriter()
  let unreadable: UnusableFile | undefined
  const feed = async () => {
    for (let at = 0; at < packed.size; at += PIECE) await writer.write((await viewOf(packed.slice(at, at + PIECE))).buffer)
    await writer.close()
  }
  feed().catch((reason: unknown) => {
    // Packed bytes that are wrong fail in the reader below as well. A disk that fails is only known here.
    if (reason instanceof UnusableFile) unreadable = reason
    writer.abort(reason).catch(() => {})
  })

  try {
    const content = new Uint8Array(size)
    let length = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return content.subarray(0, length)
      if (length + value.length > size) throw broken(name)
      content.set(value, length)
      length += value.length
    }
  } catch {
    reader.cancel().catch(() => {})
    throw unreadable ?? broken(name)
  }
}

/** The upper half of code page 437, which names are in when they are not UTF-8. */
const CODE_PAGE_437 =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\xa0'

/** Many programs write UTF-8 without saying so, so the flag for it is not asked. */
function textOf(name: Uint8Array<ArrayBuffer>): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(name)
  } catch {
    return Array.from(name, (byte) => (byte < 128 ? String.fromCharCode(byte) : CODE_PAGE_437[byte - 128])).join('')
  }
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  return crc
})

function crc32(content: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of content) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xff]
  return (crc ^ 0xffffffff) >>> 0
}
