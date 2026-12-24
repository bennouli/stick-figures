/** What the sounds of an SFZ program are called. The format has no names for them, so they come from labels and sample files. */

import type { LibrarySound } from './library'
import { directoryOf, fileNameOf } from './sfzText'
import { meaningOf } from './words'

/** Velocities and takes: "vl3", "V07", "rr2", "RR1". */
const MARK = /^(v|vl|vel|velocity|layer|r|rr|take)\d+$/i

/** What is longer is no name. */
const LONGEST = 200
const MOST_FOLDERS = 5

/**
 * The names of a sound that plays these samples on this note. The samples of a sound are the same drum struck harder
 * and softer, through several microphones, so what their names have in common is what was struck.
 */
export function namesOf(samples: string[], labels: string[], note: number): Pick<LibrarySound, 'name' | 'otherNames'> {
  const words = samples.map((sample) => wordsOf(sample, note))
  const shared = inAll(words)
  // "kick1" and "kick2" have no word in common, but for their numbers.
  const file = (shared.length > 0 ? shared : inAll(words.map((each) => each.map((word) => word.replace(/\d+$/, ''))))).join(' ').slice(0, LONGEST)
  const folders = inAll(samples.map((sample) => foldersOf(sample)))
  const path = [...folders, file].filter((step) => step !== '').join('/').slice(-LONGEST)
  const label = labels.join(' ').slice(0, LONGEST)

  const [byFile, byLabel] = [meaningOf(file), meaningOf(label)]
  // A label is written for the user, but it can say less than the files: "Snare" over the files of a rimshot.
  const isLabelGood = byLabel && (!byFile || (byFile.drum === byLabel.drum && byFile.distance === byLabel.distance))
  const name = isLabelGood ? label : byFile ? file : inFolder(folders, file) || label || fileNameOf(samples[0])
  const otherNames = [...new Set([path, label])].filter((other) => other !== '' && other !== name)
  return { name, ...(otherNames.length > 0 && { otherNames }) }
}

/** Of a file that is called "01" or "k" the folder can tell which drum it is: "kick 01". */
function inFolder(folders: string[], file: string): string {
  const folder = folders.findLast((each) => meaningOf(each) !== null) ?? (/[a-z]{2}/i.test(file) ? undefined : folders.at(-1))
  return [folder, file].filter(Boolean).join(' ')
}

/** The folders of a sample, without those that all the samples are in: in most libraries that is one called "Samples". */
function foldersOf(sample: string): string[] {
  const folders = directoryOf(sample).split('/')
  return folders.slice(folders.findIndex((folder) => /^samples?$/i.test(folder)) + 1).slice(-MOST_FOLDERS)
}

function wordsOf(sample: string, note: number): string[] {
  const words = fileNameOf(sample).replace(/\.\w{3,4}$/, '').split(/[\s_\-.#()]+/).filter((word) => word !== '' && !MARK.test(word))
  // "36-Kick-1": the note it is on is no part of the name.
  return words.length > 1 && Number(words[0]) === note ? words.slice(1) : words
}

/** What the first has in common with all the others, each once and in its order. */
function inAll([first, ...others]: string[][]): string[] {
  const sets = others.map((each) => new Set(each))
  return [...new Set(first)].filter((word) => word !== '' && sets.every((set) => set.has(word)))
}
