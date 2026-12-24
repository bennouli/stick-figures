/**
 * Reads plain sound files in an archive or a folder (rule I2). There is nothing but their names to go by: which drum it
 * is, and where the name has a mark for it, how hard it was struck and which take of several it is.
 */

import { type LibraryFile, UnusableFile } from '../archive/files'
import type { LibrarySound, Region } from './library'
import { licenceIn } from './licence'
import type { LibraryReader } from './readers'
import { directoryOf, fileNameOf } from './sfzText'
import { shortNames } from './shortNames'
import { contentOf } from './soundFile'
import { meaningOf } from './words'

/** What a browser may be able to decode. Whether it is, is found out when the sound is needed (rule I10). */
const SOUND_FILE = /\.(wave?|aif[fc]?|flac|og[ga]|opus|mp3|m4a|aac|caf)$/i
/** So many are a collection of libraries, in which nobody finds a drum. */
const MOST_SOUNDS = 2000
const LONGEST_PATH = 1000
/** What is longer is no name, and is not searched for marks. */
const LONGEST_NAME = 200

// macOS puts a file of its own beside each one, with the same name after "._".
const isSound = ({ name }: LibraryFile) => name.length <= LONGEST_PATH && SOUND_FILE.test(name) && !fileNameOf(name).startsWith('.')

export const wav: LibraryReader = {
  canRead: async (files) => files.some(isSound),

  async programs(files, signal) {
    signal?.throwIfAborted()
    const byPath = new Map(files.filter(isSound).map((file) => [file.name, file]))
    const paths = [...byPath.keys()]
    const sounds = soundsIn(paths)
    if (sounds.length > MOST_SOUNDS) throw tooMany()
    // Without a folder around them all there is only the name of what the user chose.
    const [folder] = paths[0].split('/')
    const name = paths.every((path) => path.startsWith(`${folder}/`)) ? folder : ''
    return [
      {
        name,
        read: async () => ({
          name,
          ...(await licenceIn(files, byPath.get(sounds[0].id)!)),
          sounds,
          sample: (key) => contentOf(byPath.get(key)!),
        }),
      },
    ]
  },
}

/** What the name of a file says beside the drum. */
interface Marks {
  path: string
  /** Its path without the ending and the marks. Files that share it are one sound. */
  sound: string
  /** How hard it was struck, compared with the others: a number, or a word on a scale of our own. */
  number?: number
  word?: number
  take?: number
}

/** "V07", "vel 3", "vl1", "Velocity-96", with what may follow it: "_2" or "(2)", another recording of the same. */
const VELOCITY = /(?:^|[-_. (]|(?<=[a-z])(?=V))(?:v|V)(?:el(?:ocity)?|EL(?:OCITY)?|l|L)?[-_. ]?(\d{1,3})(?!\d)\)?(?:[-_. ]?\(?(\d{1,2})\)?$)?/
/** "RR2", "Take 1", "Round Robin 3". */
const TAKE = /(?:^|[-_. (]|(?<=\d))(?:rr|take|round[-_ ]?robin)[-_. ]?(\d{1,3})(?!\d)\)?/i
/** Only beside a velocity: alone it can be the right side, or a rack tom. */
const SHORT_TAKE = /(?:[-_. (]|(?<=\d))r(\d{1,2})(?!\d)\)?/i

/** Words for how hard a drum is struck, from soft to hard. */
const STRENGTHS: Record<string, number> = {
  ppp: 1, softest: 1, quietest: 1,
  pp: 2, ghost: 2,
  p: 3, soft: 3, quiet: 3, light: 3,
  mp: 4,
  med: 5, medium: 5, normal: 5,
  mf: 6,
  f: 7, hard: 7, loud: 7, heavy: 7,
  ff: 8,
  fff: 9, hardest: 9, loudest: 9,
}
const NORMAL = 5

/** Takes a part out of a name, and leaves one mark between what was on both sides of it. */
function without(name: string, at: number, length: number): string {
  const [before, after] = [name.slice(0, at).replace(/(?<![-_. (])[-_. (]+$/, ''), name.slice(at + length).replace(/^[-_. )]+/, '')]
  return before && after ? `${before}-${after}` : before || after
}

function marksOf(path: string): Marks {
  const directory = directoryOf(path)
  let name = fileNameOf(path).replace(SOUND_FILE, '')
  if (name.length > LONGEST_NAME) return { path, sound: path.replace(SOUND_FILE, '') }
  const found: Omit<Marks, 'path' | 'sound'> = {}
  const take = (pattern: RegExp) => {
    const match = pattern.exec(name)
    if (!match) return null
    name = without(name, match.index, match[0].length)
    return match
  }

  const velocity = take(VELOCITY)
  if (velocity) {
    found.number = Number(velocity[1])
    if (velocity[2]) found.take = Number(velocity[2])
  }
  const round = take(TAKE) ?? (velocity && take(SHORT_TAKE))
  if (round) found.take = Number(round[1])
  if (!velocity) {
    // "KickSoft" are two words, as "Kick-Soft" are. The last one counts: "Hard Rock Kick soft".
    const word = [...name.matchAll(/[A-Z]?[a-z]+|[A-Z]+/g)].findLast(([word]) => Object.hasOwn(STRENGTHS, word.toLowerCase()))
    if (word) {
      found.word = STRENGTHS[word[0].toLowerCase()]
      const number = /^[-_. ]?\(?(\d{1,2})\)?$/.exec(name.slice(word.index + word[0].length))
      if (number) found.take ??= Number(number[1])
      name = without(name, word.index, word[0].length + (number?.[0].length ?? 0))
    }
  }
  // A name of nothing but marks leaves its folder: "Kick/v1.wav" is the kick.
  return { path, sound: [directory, name].filter(Boolean).join('/') || path.replace(SOUND_FILE, ''), ...found }
}

const byPath = (a: Marks, b: Marks) => a.path.localeCompare(b.path, 'en', { numeric: true })
const tooMany = () => new UnusableFile('There are more than 2,000 sounds in it. Choose a folder with fewer of them.')

/** Files whose names differ only in their marks are one sound. All others are sounds of their own. */
function soundsIn(paths: string[]): LibrarySound[] {
  const alike = new Map<string, Marks[]>()
  for (const path of paths) {
    const marks = marksOf(path)
    const key = marks.sound.toLowerCase().replace(/[-_. ]+/g, ' ')
    const others = alike.get(key)
    if (others) others.push(marks)
    else alike.set(key, [marks])
    // Before anything else is done with them, for a whole disk can have been chosen.
    if (alike.size > MOST_SOUNDS) throw tooMany()
  }

  const inOrder = [...alike.values()].map((files) => files.sort(byPath)).sort(([a], [b]) => byPath(a, b))
  const found = inOrder.flatMap((files): { path: string; files: string[]; regions: Region[] }[] => {
    const layers = layersOf(files)
    if (layers) return [{ path: files[0].sound, files: files.map(({ path }) => path), regions: regionsOf(layers) }]
    // The marks were none: "Medium tom" is a tom, and a number that no other file has says nothing.
    return files.map(({ path, sound, number }) => ({ path: files.length === 1 && number !== undefined ? sound : path.replace(SOUND_FILE, ''), files: [path], regions: [{ sample: path }] }))
  })
  const names = shortNames(found.map(({ path }) => path))
  return found.map(({ path, files, regions }, index) => {
    // "Snare/01" and not "01", which is also what the user has to choose by.
    const withFolder = path.split('/').slice(-2).join('/')
    const name = !meaningOf(names[index]) && meaningOf(withFolder) && !names[index].includes('/') ? withFolder : names[index]
    return { id: files[0], name, otherNames: [files[0]], regions }
  })
}

/** The files of a sound by how hard it was struck, the softest first, and in each layer its takes. null: they are no layers and no takes. */
function layersOf(files: Marks[]): { upTo: number; files: string[] }[] | null {
  const hasNumbers = files.every(({ number }) => number !== undefined)
  // Beside "Kick-Soft" and "Kick-Hard", "Kick" is the one between them.
  const hasWords = !hasNumbers && files.every(({ number }) => number === undefined) && files.some(({ word }) => word !== undefined)
  if (files.length < 2 || !(hasNumbers || hasWords || files.every(({ take }) => take !== undefined))) return null

  const strengthOf = ({ number, word }: Marks) => (hasNumbers ? number! : hasWords ? (word ?? NORMAL) : 0)
  const strengths = [...new Set(files.map(strengthOf))].sort((a, b) => a - b)
  const hardest = strengths.at(-1)!
  // Numbers up to 127 with room between them are velocities. Others only count the layers.
  const areVelocities = hasNumbers && hardest <= 127 && hardest > 40
  return strengths.map((strength, index) => ({
    upTo: areVelocities && strength !== hardest ? strength : Math.round((127 * (index + 1)) / strengths.length),
    files: files.filter((file) => strengthOf(file) === strength).sort((a, b) => (a.take ?? 0) - (b.take ?? 0)).map(({ path }) => path),
  }))
}

/**
 * A recording that was struck softer is softer already. How much is for the library to say, and this one cannot: with
 * the square of the velocity on top, the soft layers would hardly be heard, so it is the velocity itself, as in Hydrogen.
 */
const byVelocity = (velocity: number) => velocity / 127

const regionsOf = (layers: { upTo: number; files: string[] }[]): Region[] =>
  layers.flatMap(({ upTo, files }, index) => {
    const lowest = index === 0 ? 1 : layers[index - 1].upTo + 1
    return files.map((sample, at) => ({
      sample,
      velocities: [lowest, upTo],
      ...(layers.length > 1 && { loudness: byVelocity }),
      ...(files.length > 1 && { turn: { at, of: files.length } }),
    }))
  })
