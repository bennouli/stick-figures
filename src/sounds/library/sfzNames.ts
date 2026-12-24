/** What the sounds of an SFZ program are called. The format has no names for them, so they come from labels and sample files. */

import { directoryOf, fileNameOf } from '../archive/folder'
import type { LibrarySound } from './library'
import type { Spend } from './sfzText'
import { meaningOf } from './words'

/** Velocities and takes: "vl3", "V07", "rr2", "RR1". */
const MARK = /^(v|vl|vel|velocity|layer|r|rr|take)\d+$/i

/** What is longer is no name. */
const LONGEST = 200
const MOST_FOLDERS = 5

/** The words of a file name, each once and in their order. */
interface Words {
  all: Set<string>
  /** Without the numbers at their ends: "kick1" and "kick2" have no word in common, but for these. */
  bare: Set<string>
}

/** What the path of a sample says. */
interface Parts {
  words: Words
  /** "36-Kick-1": the note it is on is no part of the name. These are the words when it is on that note. */
  onNote?: { note: number; words: Words }
  folders: Set<string>
}

/**
 * Names the sounds of a program. A sample can lie on every key, so its path is taken apart only once. `spend` counts the
 * work (rule I4).
 */
export function namer(spend: Spend) {
  const known = new Map<string, Parts>()
  const partsOf = (sample: string): Parts => {
    let parts = known.get(sample)
    if (!parts) {
      spend(sample.length)
      parts = readPath(sample)
      known.set(sample, parts)
    }
    return parts
  }

  /** What the first has in common with all the others, in its order. */
  const inAll = ([first, ...others]: Set<string>[]): string[] => {
    let shared = [...first]
    for (const other of others) {
      if (shared.length === 0) break
      spend(shared.length)
      shared = shared.filter((word) => other.has(word))
    }
    return shared
  }

  /**
   * The names of a sound that plays these samples on this note. The samples of a sound are the same drum struck harder
   * and softer, through several microphones, so what their names have in common is what was struck.
   */
  return function namesOf(samples: string[], labels: string[], note: number): Pick<LibrarySound, 'name' | 'otherNames'> {
    const parts = samples.map(partsOf)
    const words = parts.map(({ words, onNote }) => (onNote?.note === note ? onNote.words : words))
    const shared = inAll(words.map(({ all }) => all))
    const file = (shared.length > 0 ? shared : inAll(words.map(({ bare }) => bare))).join(' ')
    const folders = inAll(parts.map((each) => each.folders))
    const path = [...folders, file].filter((step) => step !== '').join('/').slice(-LONGEST)
    const label = labels.join(' ').slice(0, LONGEST)

    const [byFile, byLabel] = [meaningOf(file), meaningOf(label)]
    // A label is written for the user, but it can say less than the files: "Snare" over the files of a rimshot.
    const isLabelGood = byLabel && (!byFile || (byFile.drum === byLabel.drum && byFile.distance === byLabel.distance))
    const name = isLabelGood ? label : byFile ? file : inFolder(folders, file) || label || fileNameOf(samples[0])
    const otherNames = [...new Set([path, label])].filter((other) => other !== '' && other !== name)
    return { name: name.slice(0, LONGEST), ...(otherNames.length > 0 && { otherNames }) }
  }
}

/** Of a file that is called "01" or "k" the folder can tell which drum it is: "kick 01". */
function inFolder(folders: string[], file: string): string {
  const folder = folders.findLast((each) => meaningOf(each) !== null) ?? (/[a-z]{2}/i.test(file) ? undefined : folders.at(-1))
  return [folder, file].filter(Boolean).join(' ')
}

function readPath(sample: string): Parts {
  const written = fileNameOf(sample).replace(/\.\w{3,4}$/, '').slice(0, LONGEST)
  const words = written.split(/[\s_\-.#()]+/).filter((word) => word !== '' && !MARK.test(word))
  const note = words.length > 1 ? Number(words[0]) : NaN
  return { words: wordsIn(words), ...(!Number.isNaN(note) && { onNote: { note, words: wordsIn(words.slice(1)) } }), folders: new Set(foldersOf(sample)) }
}

const wordsIn = (words: string[]): Words => ({ all: new Set(words), bare: new Set(words.map((word) => word.replace(/(?<!\d)\d+$/, '')).filter(Boolean)) })

/** The folders of a sample, without those that all the samples are in: in most libraries that is one called "Samples". */
function foldersOf(sample: string): string[] {
  const folders = directoryOf(sample).split('/')
  return folders.slice(folders.findIndex((folder) => /^samples?$/i.test(folder)) + 1).slice(-MOST_FOLDERS).filter(Boolean)
}
