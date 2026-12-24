/** A zip writer for tests: small files whole in memory, and what a broken or hostile file says wrongly. */

import { UnusableFile } from '@/sounds/archive/files'

export interface ZipFile {
  name: string | Uint8Array<ArrayBuffer>
  content: string | Uint8Array<ArrayBuffer>
  /** Compressed with deflate. Otherwise the file is stored as it is. */
  deflate?: boolean
  /** Written instead of what is true. `size` is the unpacked size. */
  says?: { size?: number; packedSize?: number; crc?: number; method?: number; flags?: number; offset?: number }
}

const bytes = (value: string | Uint8Array<ArrayBuffer>) => (typeof value === 'string' ? new TextEncoder().encode(value) : value)

async function deflated(content: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const { readable, writable } = new CompressionStream('deflate-raw')
  const writer = writable.getWriter()
  void writer.write(content)
  void writer.close()
  return new Uint8Array(await new Response(readable).arrayBuffer())
}

/** The checksum of a zip entry, bit by bit. */
function crc32(content: Uint8Array): number {
  let crc = ~0
  for (const byte of content) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return ~crc >>> 0
}

/** Numbers written one after the other, each as [value, how many bytes]. */
function record(...fields: [value: number, size: 2 | 4][]): Uint8Array<ArrayBuffer> {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [, size]) => sum + size, 0)))
  let at = 0
  for (const [value, size] of fields) {
    if (size === 2) view.setUint16(at, value, true)
    else view.setUint32(at, value, true)
    at += size
  }
  return new Uint8Array(view.buffer)
}

/** What surrounds the archive, and what the record at its end says instead of what is true. */
interface Around {
  before?: string
  comment?: string
  end?: { count?: number; size?: number; offset?: number }
}

export async function zipOf(files: ZipFile[], { before = '', comment = '', end = {} }: Around = {}): Promise<Blob> {
  const parts: Uint8Array<ArrayBuffer>[] = []
  const directory: Uint8Array<ArrayBuffer>[] = []
  let at = 0
  for (const { name, content, deflate, says = {} } of files) {
    const plain = bytes(content)
    const packed = deflate ? await deflated(plain) : plain
    const [method, crc, packedSize, size] = [says.method ?? (deflate ? 8 : 0), says.crc ?? crc32(plain), says.packedSize ?? packed.length, says.size ?? plain.length]
    // Flag 11: the name is UTF-8. A name given as bytes is in whatever its test wants it to be in.
    const flags = says.flags ?? (typeof name === 'string' ? 0x800 : 0)
    // The local header has an extra field that the directory does not have, as in the zips of many tools.
    const extra = record([0x5455, 2], [1, 2], [0, 2])
    const header = record([0x04034b50, 4], [20, 2], [flags, 2], [method, 2], [0, 4], [crc, 4], [packedSize, 4], [size, 4], [bytes(name).length, 2], [extra.length, 2])
    directory.push(
      record([0x02014b50, 4], [20, 2], [20, 2], [flags, 2], [method, 2], [0, 4], [crc, 4], [packedSize, 4], [size, 4], [bytes(name).length, 2]),
      record([0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [says.offset ?? at, 4]),
      bytes(name),
    )
    const local = [header, bytes(name), extra, packed]
    parts.push(...local)
    at += local.reduce((sum, part) => sum + part.length, 0)
  }
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0)
  const count = end.count ?? files.length
  const last = record([0x06054b50, 4], [0, 2], [0, 2], [count, 2], [count, 2], [end.size ?? directorySize, 4], [end.offset ?? at, 4], [bytes(comment).length, 2])
  return new Blob([bytes(before), ...parts, ...directory, last, bytes(comment)])
}

/** The sentence a file is refused with. Fails when it is not refused, or with an error that is not meant for the user. */
export async function refusal(reading: Promise<unknown>): Promise<string> {
  try {
    await reading
  } catch (reason) {
    if (reason instanceof UnusableFile) return reason.message
    throw reason
  }
  throw new Error('The file was not refused')
}
