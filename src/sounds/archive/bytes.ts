import { UnusableFile } from './files'

/** Reads a part of the file that the user chose. */
export async function viewOf(part: Blob): Promise<DataView<ArrayBuffer>> {
  try {
    return new DataView(await part.arrayBuffer())
  } catch {
    throw new UnusableFile('The file could not be read. It may have been moved or changed.')
  }
}

/**
 * How much is unpacked at a time. It becomes at most about a thousand times as much, so a file made to fill the memory
 * is noticed long before it does.
 */
const PIECE = 64 * 1024

/** Unpacks piece by piece. Whoever has had enough of them just stops asking. Packed bytes that are wrong fail with `broken`. */
export async function* unpacked(packed: Blob, format: CompressionFormat, broken: () => UnusableFile): AsyncGenerator<Uint8Array<ArrayBuffer>> {
  const { readable, writable } = new DecompressionStream(format)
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
    for (;;) {
      let next: ReadableStreamReadResult<Uint8Array<ArrayBuffer>>
      try {
        next = await reader.read()
      } catch {
        throw unreadable ?? broken()
      }
      if (next.done) return
      yield next.value
    }
  } finally {
    reader.cancel().catch(() => {})
  }
}
