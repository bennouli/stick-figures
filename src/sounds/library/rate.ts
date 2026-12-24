/**
 * The sample rate of a sound file as its header has it, or undefined for a format whose header is not read here. The
 * browser does not tell it, and changes the rate as it decodes, while libraries count in frames of the file.
 */
export function rateOf(bytes: ArrayBuffer): number | undefined {
  const view = new DataView(bytes)
  const tag = (at: number, length = 4) => (at + length <= bytes.byteLength ? String.fromCharCode(...new Uint8Array(bytes, at, length)) : '')
  const rate = readRate(view, tag)
  return rate !== undefined && rate > 0 ? rate : undefined
}

function readRate(view: DataView, tag: (at: number, length?: number) => string): number | undefined {
  if (tag(0) === 'RIFF' && tag(8) === 'WAVE') {
    for (let at = 12; at + 16 <= view.byteLength; ) {
      if (tag(at) === 'fmt ') return view.getUint32(at + 12, true)
      const size = view.getUint32(at + 4, true)
      at += 8 + size + (size % 2)
    }
  }
  // 20 bits, after the block and frame sizes of the first block.
  if (tag(0) === 'fLaC' && view.byteLength >= 22) return view.getUint32(18) >>> 12
  if (tag(0) === 'OggS') {
    if (tag(28, 7) === '\x01vorbis' && view.byteLength >= 44) return view.getUint32(40, true)
    // Opus is always decoded at 48 kHz, whatever was recorded.
    if (tag(28, 8) === 'OpusHead') return 48000
  }
}
