/** The text in these bytes. Older programs did not write UTF-8, but what Windows had. */
export function textOf(bytes: Uint8Array | ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** The text up to the first 0, which fills up a place of a fixed length. */
export function textUpTo0(bytes: Uint8Array): string {
  const end = bytes.indexOf(0)
  return textOf(end < 0 ? bytes : bytes.subarray(0, end))
}
