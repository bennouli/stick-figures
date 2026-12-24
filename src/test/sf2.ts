/** An SF2 writer for tests: small banks whole in memory, and what a broken file says wrongly. */

export interface Sf2Zone {
  /** The name of the instrument, in a preset, or of the sample. Left out: a global zone. */
  plays?: string
  keys?: [lowest: number, highest: number]
  velocities?: [lowest: number, highest: number]
  /** Any other generators, by their number. */
  generators?: Record<number, number>
}

export interface Sf2Sample {
  name: string
  /** Frames from -32768 to 32767. */
  frames: number[]
  rate?: number
  rootKey?: number
  correction?: number
  /** 1 is mono, 2 right, 4 left. */
  type?: number
  /** The other side of a stereo pair. */
  link?: string
  /** Counted from the sample's start. */
  loop?: [from: number, end: number]
  /** Written instead of what is true, from the start of all the sound. */
  says?: { start?: number; end?: number }
}

export interface Sf2 {
  info?: Record<string, string>
  version?: number
  presets: { name: string; bank?: number; program?: number; zones: Sf2Zone[] }[]
  instruments: { name: string; zones: Sf2Zone[] }[]
  samples: Sf2Sample[]
}

type Field = [value: number, size: 1 | 2 | 4]

const KEYS = 43
const VELOCITIES = 44

/** Written in one go: the banks that are made to take long to read have a million fields. */
function bytesOf(...parts: (string | Field[] | Uint8Array)[]): Uint8Array<ArrayBuffer> {
  const written = parts.map((part) => (typeof part === 'string' ? Uint8Array.from(new TextEncoder().encode(part)) : part))
  const bytes = new Uint8Array(written.reduce((sum, part) => sum + (part instanceof Uint8Array ? part.length : part.reduce((all, [, size]) => all + size, 0)), 0))
  let at = 0
  for (const part of written) {
    if (part instanceof Uint8Array) {
      bytes.set(part, at)
      at += part.length
    } else {
      for (const [value, size] of part) for (let index = 0; index < size; index++) bytes[at++] = (value >> (8 * index)) & 0xff
    }
  }
  return bytes
}

const chunk = (id: string, ...content: Parameters<typeof bytesOf>) => {
  const bytes = bytesOf(...content)
  return bytesOf(id, [[bytes.length, 4]], bytes, bytes.length % 2 ? '\0' : '')
}
const nameOf = (name: string) => name.slice(0, 20).padEnd(20, '\0')

/** The records of the presets or the instruments, their zones and generators. */
function tables(holders: { zones: Sf2Zone[] }[], names: string[], plays: number) {
  const starts: number[] = []
  const bags: Field[] = []
  const generators: Field[] = []
  const add = (generator: number, value: number) => generators.push([generator, 2], [value, 2])
  // The first of each name, as `indexOf` finds it.
  const indices = new Map(names.map((name, index) => [name, index] as const).reverse())
  const startZone = () => bags.push([generators.length / 2, 2], [0, 2])
  for (const { zones } of holders) {
    starts.push(bags.length / 2)
    for (const { keys, velocities, generators: others = {}, plays: played } of zones) {
      startZone()
      if (keys) add(KEYS, keys[0] | (keys[1] << 8))
      if (velocities) add(VELOCITIES, velocities[0] | (velocities[1] << 8))
      for (const [generator, value] of Object.entries(others)) add(Number(generator), value)
      if (played !== undefined) add(plays, indices.get(played) ?? -1)
    }
  }
  starts.push(bags.length / 2)
  startZone()
  add(0, 0)
  return { starts, bags, generators }
}

export function sf2Of({ info = { INAM: 'Test bank' }, version = 2, presets, instruments, samples }: Sf2): Uint8Array<ArrayBuffer> {
  const sampleNames = samples.map(({ name }) => name)
  const ofPresets = tables(presets, instruments.map(({ name }) => name), 41)
  const ofInstruments = tables(instruments, sampleNames, 53)

  const sound: Field[] = []
  const headers = samples.flatMap(({ name, frames, rate = 44100, rootKey = 60, correction = 0, type = 1, link, loop = [0, 0], says = {} }) => {
    const start = sound.length
    sound.push(...frames.map((frame): Field => [frame, 2]))
    const places: Field[] = [[says.start ?? start, 4], [says.end ?? sound.length, 4], [start + loop[0], 4], [start + loop[1], 4]]
    // The specification asks for 46 frames of silence between two samples.
    sound.push(...Array.from({ length: 46 }, (): Field => [0, 2]))
    return [nameOf(name), [...places, [rate, 4], [rootKey, 1], [correction, 1], [link === undefined ? 0 : sampleNames.indexOf(link), 2], [type, 2]] as Field[]]
  })
  const presetHeaders = [...presets, { name: 'EOP', bank: 0, program: 0 }].flatMap(({ name, bank = 0, program = 0 }, index) => [
    nameOf(name),
    [[program, 2], [bank, 2], [ofPresets.starts[index], 2], [0, 4], [0, 4], [0, 4]] as Field[],
  ])
  const instrumentHeaders = [...instruments, { name: 'EOI' }].flatMap(({ name }, index) => [nameOf(name), [[ofInstruments.starts[index], 2]] as Field[]])
  const texts = Object.entries(info).map(([id, text]) => chunk(id, text, '\0'))

  return chunk(
    'RIFF',
    'sfbk',
    chunk('LIST', 'INFO', chunk('ifil', [[version, 2], [1, 2]]), ...texts),
    chunk('LIST', 'sdta', chunk('smpl', sound)),
    chunk(
      'LIST',
      'pdta',
      chunk('phdr', ...presetHeaders),
      chunk('pbag', ofPresets.bags),
      chunk('pgen', ofPresets.generators),
      chunk('inst', ...instrumentHeaders),
      chunk('ibag', ofInstruments.bags),
      chunk('igen', ofInstruments.generators),
      chunk('shdr', ...headers, nameOf('EOS'), [[0, 4], [0, 4], [0, 4], [0, 4], [0, 4], [0, 1], [0, 1], [0, 2], [0, 2]]),
    ),
  )
}
