/** A tar writer for tests, also of what a broken or hostile file says wrongly. */

export interface TarFile {
  name: string
  content?: string | Uint8Array<ArrayBuffer>
  /** What it is, '0' for a file. */
  kind?: string
  /** The folders in front of its name, in their own part of the header. */
  prefix?: string
  /** Written instead of what is true. */
  says?: { size?: string; checksum?: number }
}

const bytes = (value: string | Uint8Array<ArrayBuffer>) => (typeof value === 'string' ? new TextEncoder().encode(value) : value)

export function tarOf(files: TarFile[], { end = true } = {}): Blob {
  const parts: Uint8Array<ArrayBuffer>[] = []
  for (const { name, content = '', kind = '0', prefix = '', says = {} } of files) {
    const body = bytes(content)
    const header = new Uint8Array(512)
    const put = (at: number, text: string) => header.set(bytes(text), at)
    put(0, name)
    put(100, '0000644\0')
    put(124, says.size ?? `${body.length.toString(8).padStart(11, '0')}\0`)
    put(148, ' '.repeat(8))
    put(156, kind)
    put(257, 'ustar\x0000')
    put(345, prefix)
    const sum = says.checksum ?? header.reduce((all, byte) => all + byte, 0)
    put(148, `${sum.toString(8).padStart(6, '0')}\0 `)
    parts.push(header, body, new Uint8Array((512 - (body.length % 512)) % 512))
  }
  return new Blob([...parts, ...(end ? [new Uint8Array(1024)] : [])])
}

/** A record of the kind that long names and sizes are written in. */
export function paxRecord(key: string, value: string): string {
  const rest = ` ${key}=${value}\n`
  let length = bytes(rest).length + 1
  while (bytes(`${length}${rest}`).length !== length) length++
  return `${length}${rest}`
}

export const gzipped = async (blob: Blob): Promise<Blob> => {
  const { readable, writable } = new CompressionStream('gzip')
  const writer = writable.getWriter()
  void writer.write(await blob.arrayBuffer())
  void writer.close()
  return new Blob([await new Response(readable).arrayBuffer()])
}
