/**
 * Reads the kits of Hydrogen (rules I2 and I9): a `drumkit.xml` with sound files beside it. How a stroke is made of them
 * follows Hydrogen's own source, in Note.cpp and Sampler.cpp. Its filters and effects are left out.
 */

import { type LibraryFile, quoted, UnusableFile } from '../archive/files'
import type { Envelope, Library, LibrarySound, Region } from './library'
import { LONGEST_LICENCE } from './licence'
import type { LibraryReader, Program } from './readers'
import { directoryOf, fileNameOf, type Folder, folderOf } from './sfzText'
import { contentOf } from './soundFile'

/** How many kits an archive or a folder may have, and how large their texts may be together. The largest free kit has 200 kB. */
const MOST_KITS = 100
const MOST_XML_BYTES = 10_000_000
/** How many tags they may have in all. */
const MOST_TAGS = 600_000
/** Hydrogen itself allows no more. Those of a mute group each stop all the others, so their number counts twice. */
const MOST_INSTRUMENTS = 1000
/** The largest free kits have some hundreds. Each is looked at for every velocity. */
const MOST_LAYERS = 20_000
/** A layer is several regions when other layers begin or end within it. */
const MOST_REGIONS = 100_000
const LONGEST_NAME = 200

const isKit = ({ name }: LibraryFile) => fileNameOf(name).toLowerCase() === 'drumkit.xml'

export const hydrogen: LibraryReader = {
  canRead: async (files) => files.some(isKit),

  async programs(files) {
    const folder = folderOf(files)
    const kits = files.filter(isKit).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
    if (kits.length > MOST_KITS || kits.reduce((sum, { size }) => sum + size, 0) > MOST_XML_BYTES) {
      throw new UnusableFile('There are too many Hydrogen kits in it, or they are too large.')
    }
    const found: Program[] = []
    const work: Work = { tags: 0, layers: 0, regions: 0 }
    let problem: UnusableFile | undefined
    for (const kit of kits) {
      // The page has to stay usable when there are many.
      await new Promise<void>((resolve) => setTimeout(resolve))
      try {
        const library = libraryOf(kit, rootOf(new Uint8Array(await kit.read()), kit.name, work), folder, work)
        found.push({ name: library.name, read: async () => library })
      } catch (reason) {
        if (!(reason instanceof UnusableFile)) throw reason
        problem ??= reason
      }
    }
    if (found.length === 0 && problem) throw problem
    return found
  },
}

/** What was done so far for all the kits. What a kit that fails has cost stays counted. */
interface Work {
  tags: number
  layers: number
  regions: number
}

const tooLarge = (kit: string) => new UnusableFile(`${quoted(kit)} is made of too many parts to be read here.`)

/** The root element of a kit's text. */
function rootOf(bytes: Uint8Array, name: string, work: Work): Element {
  const text = textOf(bytes)
  for (let at = text.indexOf('<'); at >= 0; at = text.indexOf('<', at + 1)) if (++work.tags > MOST_TAGS) throw tooLarge(name)
  const begins = rootIn(text)
  // Entities are declared in a document type. They can grow without end or point to other files, so there may be none.
  // The one of HTML that the description of many kits has in it is text, and comes after the root begins.
  if (text.startsWith('<!', begins)) throw new UnusableFile(`${quoted(name)} declares a document type, which is not read here.`)

  const parsed = new DOMParser().parseFromString(text.slice(begins), 'application/xml')
  const root = parsed.documentElement
  if (parsed.getElementsByTagName('parsererror').length > 0 || root?.localName !== 'drumkit_info') throw new UnusableFile(`${quoted(name)} is broken.`)
  return root
}

/** Where the text goes on after the comments and declarations in front of its root. */
function rootIn(text: string): number {
  for (let at = 0; ; ) {
    while (/\s/.test(text.charAt(at))) at++
    const [close, from] = text.startsWith('<?', at) ? ['?>', at + 2] : text.startsWith('<!--', at) ? ['-->', at + 4] : ['', at]
    const end = close ? text.indexOf(close, from) : -1
    if (end < 0) return at
    at = end + close.length
  }
}

/** By their names alone: older kits have no namespace. */
const childrenIn = (parent: Element, name: string) => Array.from(parent.children).filter(({ localName }) => localName === name)
const childIn = (parent: Element, name: string) => Array.from(parent.children).find(({ localName }) => localName === name)

const textIn = (parent: Element, name: string) => childIn(parent, name)?.textContent.trim() ?? ''
/** Some versions wrote numbers as the user's language does, with a comma. */
function numberIn(parent: Element, name: string, otherwise: number): number {
  const text = textIn(parent, name).replace(',', '.')
  return text === '' || !Number.isFinite(Number(text)) ? otherwise : Number(text)
}
const readable = (text: string) => decodedAgain(text) ?? text
const nameIn = (parent: Element) => readable(textIn(parent, 'name')).slice(0, LONGEST_NAME)
const isMuted = (element: Element) => textIn(element, 'isMuted') === 'true'

function libraryOf(kit: LibraryFile, root: Element, folder: Folder, work: Work): Library {
  const directory = directoryOf(kit.name)
  const files = finderIn(folder, directory)
  // Until format 2 the volume of a component is in a list of the kit's.
  const list = childIn(root, 'componentList')
  const volumes = new Map((list ? childrenIn(list, 'drumkitComponent') : []).map((component) => [textIn(component, 'id'), numberIn(component, 'volume', 1)]))
  const instruments = childrenIn(childIn(root, 'instrumentList') ?? root, 'instrument')
  if (instruments.length > MOST_INSTRUMENTS) throw tooLarge(kit.name)

  const read = instruments.flatMap((instrument, index) => {
    // Old kits are filled up with instruments that are muted and have no sound.
    const regions = isMuted(instrument) ? [] : regionsOf(instrument, { volumes, keyOf: files.keyOf, work, kit: kit.name })
    return regions.length > 0 ? [{ instrument, index, regions, group: numberIn(instrument, 'muteGroup', -1) }] : []
  })
  if (read.length === 0) throw new UnusableFile(`${quoted(kit.name)} has no sounds.`)
  if (!files.isAnyThere()) throw new UnusableFile(`The sound files of ${quoted(kit.name)} are not in what you chose. Choose the whole kit, as one file or a folder.`)

  const groups = new Map<number, number[]>()
  for (const { index, group } of read) {
    const others = groups.get(group)
    if (others) others.push(index)
    else groups.set(group, [index])
  }
  const sounds = read.map(({ instrument, index, regions, group }): LibrarySound => {
    const type = textIn(instrument, 'type').slice(0, LONGEST_NAME)
    const note = textIn(instrument, 'midiOutNote')
    const file = regions[0].sample
    // An instrument of a mute group stops the others, but not itself: each has a group of its own, and is stopped by theirs.
    const others = group < 0 ? [] : groups.get(group)!.filter((other) => other !== index)
    return {
      id: `${index}`,
      name: nameIn(instrument) || fileNameOf(file).replace(/\.\w+$/, ''),
      ...(type && { type }),
      otherNames: [directory && file.startsWith(`${directory}/`) ? file.slice(directory.length + 1) : file],
      ...(/^\d{1,3}$/.test(note) && { note: Number(note) }),
      regions,
      ...(others.length > 0 && { chokeGroups: [index], chokedBy: others }),
    }
  })

  const licence = ['license', 'author'].map((name) => readable(textIn(root, name))).filter(Boolean).join('\n').slice(0, LONGEST_LICENCE)
  return {
    name: nameIn(root) || fileNameOf(directory),
    ...(licence && { licence }),
    sounds,
    async sample(key) {
      const sample = folder.find(key)
      if (!sample) throw new UnusableFile(`${quoted(key)} is not in the library.`)
      return contentOf(sample)
    },
  }
}

/** Finds the file of a layer. Its key is the path in the library, or what is written when there is no such file. */
function finderIn(folder: Folder, directory: string) {
  let isAnyThere = false
  return {
    keyOf(written: string): string {
      for (const name of [written, decodedAgain(written)]) {
        const path = name && folder.resolve(directory, name)
        const file = path ? folder.find(path) : undefined
        if (!file) continue
        isAnyThere = true
        return file.name
      }
      return written
    },
    isAnyThere: () => isAnyThere,
  }
}

/** In some kits the UTF-8 of names was taken for Latin-1 and written as UTF-8 once more, so that an "é" became "Ã©". */
function decodedAgain(name: string): string | null {
  const bytes = Array.from(name, (letter) => letter.charCodeAt(0))
  if (bytes.every((byte) => byte < 128) || bytes.some((byte) => byte > 255)) return null
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes))
  } catch {
    return null
  }
}

interface Layer {
  /** The velocities it is for, from 0 to 1. */
  min: number
  max: number
  region: Omit<Region, 'velocities' | 'turn'>
}

interface Reading {
  volumes: Map<string, number>
  keyOf(written: string): string
  work: Work
  kit: string
}

/**
 * The regions of an instrument, in any of the four layouts: its components with their layers, layers of its own, or a
 * single file. The components sound together, and each plays one of its layers.
 */
function regionsOf(instrument: Element, { volumes, keyOf, work, kit }: Reading): Region[] {
  const components = childrenIn(instrument, 'instrumentComponent')
  const gain = numberIn(instrument, 'gain', 1) * numberIn(instrument, 'volume', 1)
  const pitch = numberIn(instrument, 'pitchOffset', 0)
  const { pan, factor } = panOf(instrument)
  const envelope = envelopeOf(instrument)
  const loudness = textIn(instrument, 'applyVelocity') === 'false' ? () => 1 : byVelocity
  const choice = textIn(instrument, 'sampleSelectionAlgo')

  return (components.length > 0 ? components : [instrument]).flatMap((component) => {
    const isWhole = component === instrument
    if (isMuted(component)) return []
    const layered = childrenIn(component, 'layer')
    const elements = layered.length === 0 && isWhole ? [instrument] : layered.filter((layer) => !isMuted(layer))
    work.layers += elements.length
    if (work.layers > MOST_LAYERS) throw tooLarge(kit)
    const inComponent = isWhole ? gain : gain * numberIn(component, 'gain', 1) * (volumes.get(textIn(component, 'component_id')) ?? 1)

    const layers = elements.flatMap((element): Layer[] => {
      const isLayer = element !== instrument
      const of = (name: string, otherwise: number) => (isLayer ? numberIn(element, name, otherwise) : otherwise)
      const file = textIn(element, 'filename')
      const all = inComponent * factor * of('gain', 1)
      if (!file || !(all > 0)) return []
      const region = {
        sample: keyOf(file),
        loudness,
        level: 20 * Math.log10(all),
        cents: 100 * (pitch + of('pitch', 0)),
        ...(pan !== 0 && { pan }),
        ...(envelope && { envelope }),
      }
      return [{ min: of('min', 0), max: of('max', 1), region }]
    })
    const isInTurn = ['ROUND_ROBIN', 'RANDOM'].includes(choice || textIn(component, 'sampleSelectionAlgo'))
    return played(layers, isInTurn, (regions) => {
      work.regions += regions
      if (work.regions > MOST_REGIONS) throw tooLarge(kit)
    })
  })
}

/** Hydrogen multiplies by the velocity itself. */
const byVelocity = (velocity: number) => velocity / 127

/**
 * Which layer plays at which velocity. Of several that are for the same one the first plays, or each in its turn.
 * Between two layers can be a hole, where the nearest one plays.
 */
function played(layers: Layer[], isInTurn: boolean, count: (regions: number) => void): Region[] {
  if (layers.length === 0) return []
  const at = (velocity: number): Layer[] => {
    const fitting = layers.filter(({ min, max }) => min <= velocity && velocity <= max)
    if (fitting.length > 0) return isInTurn ? fitting : [fitting[0]]
    const away = ({ min, max }: Layer) => Math.min(Math.abs(min - velocity), Math.abs(max - velocity))
    return [layers.reduce((nearest, layer) => (away(layer) < away(nearest) ? layer : nearest))]
  }
  const regions: Region[] = []
  let from = 1
  let playing = at(1 / 127)
  for (let velocity = 2; velocity <= 128; velocity++) {
    const next = velocity <= 127 ? at(velocity / 127) : []
    if (next.length === playing.length && next.every((layer, index) => layer === playing[index])) continue
    count(playing.length)
    for (const [index, { region }] of playing.entries()) {
      regions.push({ ...region, velocities: [from, velocity - 1], ...(playing.length > 1 && { turn: { at: index, of: playing.length } }) })
    }
    from = velocity
    playing = next
  }
  return regions
}

/**
 * Hydrogen's pan makes one side softer and leaves the other as it is. Ours is at equal power, where the other side gets
 * louder: `factor` takes that back.
 */
function panOf(instrument: Element): { pan: number; factor: number } {
  const pan = Math.min(1, Math.max(-1, numberIn(instrument, 'pan', 0)))
  let [left, right] = [Math.min(1, 1 - pan), Math.min(1, 1 + pan)]
  // Until format 2 there is a number for each side.
  if (!childIn(instrument, 'pan')) {
    const sides = [numberIn(instrument, 'pan_L', 1), numberIn(instrument, 'pan_R', 1)]
    const most = Math.max(...sides)
    if (Math.min(...sides) >= 0 && most > 0) [left, right] = sides.map((side) => side / most)
  }
  if (left === right) return { pan: 0, factor: 1 }
  const angle = Math.atan2(right, left)
  return { pan: (angle * 4) / Math.PI - 1, factor: Math.SQRT1_2 / Math.max(Math.cos(angle), Math.sin(angle)) }
}

/** It is written in frames. Most kits have one that changes nothing. */
function envelopeOf(instrument: Element): Envelope | undefined {
  const seconds = (name: string) => Math.min(100, Math.max(0, numberIn(instrument, name, 0)) / 44100)
  const sustain = Math.min(1, Math.max(0, numberIn(instrument, 'Sustain', 1)))
  const attack = seconds('Attack')
  if (sustain === 1) return attack > 0 ? { attack } : undefined
  // Hydrogen's decay ends at the sustain. Ours is the time it takes to fall by 100 dB.
  const fall = sustain > 0 ? Math.min(100, -20 * Math.log10(sustain)) : 100
  return { attack, decay: (seconds('Decay') * 100) / fall, sustain }
}

function textOf(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}
