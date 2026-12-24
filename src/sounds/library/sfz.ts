/**
 * Reads sample libraries in SFZ (rules I2 and I9): texts that say which sound files are played on which note. A library
 * can have several of them, its programs.
 */

import { type LibraryFile, quoted, UnusableFile } from '../archive/files'
import { licenceIn } from './licence'
import type { Library, LibrarySound, Region } from './library'
import { guess, missingFrom } from './match'
import type { LibraryReader, Program } from './readers'
import { namer } from './sfzNames'
import { shortNames } from './shortNames'
import { contentOf } from './soundFile'
import { groupsOf, isSilent, isStruck, keysOf, labelsOf, type Keys, pedalIn, pedalOf, programListener, regionOn, sampleOf, type Setting, settingOf, type SfzProgram, withPedal, workOf, type WrittenRegion } from './sfzRegions'
import { allWork, directoryOf, fileNameOf, type Folder, folderOf, readProgram, type Spend, textReader, workOn } from './sfzText'

/** So many files are looked into for programs. What comes after them is not offered. */
const MOST_FILES = 2000
/** The largest free libraries have 70. */
const MOST_SOUNDS = 2000
const LONGEST_PATH = 1000

// macOS puts a file of its own beside each one, with the same name after "._".
const isProgram = ({ name }: LibraryFile) => name.length <= LONGEST_PATH && /\.sfz$/i.test(name) && !fileNameOf(name).startsWith('._')

const withoutEnding = (path: string) => path.replace(/\.sfz$/i, '')

export const sfz: LibraryReader = {
  canRead: async (files) => files.some(isProgram),

  async programs(files) {
    const folder = folderOf(files)
    const textOf = textReader()
    const found: Found[] = []
    const included = new Set<string>()
    let problem: UnusableFile | undefined
    const work = allWork()
    // What is on top is hardly ever a part of something else, so that most parts are not looked into.
    const depthOf = ({ name }: LibraryFile) => name.split('/').length
    const candidates = files.filter(isProgram).sort((a, b) => depthOf(a) - depthOf(b) || a.name.localeCompare(b.name, 'en', { numeric: true }))
    for (const file of candidates.slice(0, MOST_FILES)) {
      if (included.has(file.name)) continue
      if (work.left <= 0) break
      // Some libraries have hundreds of these texts. The page has to stay usable meanwhile.
      await new Promise<void>((resolve) => setTimeout(resolve))
      try {
        const { library, regions, includes } = await readLibrary(file, folder, textOf, workOn(file, work))
        for (const name of includes) included.add(name)
        const { mapping } = guess(library)
        found.push({ file, regions, drums: Object.keys(mapping).length, isComplete: missingFrom(mapping).length === 0 })
      } catch (reason) {
        if (!(reason instanceof UnusableFile)) throw reason
        problem ??= reason
      }
    }

    const whole = found.filter(({ file }) => !included.has(file.name))
    if (whole.length === 0 && problem) throw problem
    // Without a kick and a snare an import cannot be finished. Such a program is a part, for playing one drum alone.
    const complete = whole.filter(({ isComplete }) => isComplete)
    const offered = (complete.length > 0 ? complete : whole).sort((a, b) => b.drums - a.drums || b.regions - a.regions)
    const names = shortNames(offered.map(({ file }) => withoutEnding(file.name)))
    return offered.map(({ file }, index): Program => ({
      name: names[index],
      read: async () => {
        const { library } = await readLibrary(file, folder, textReader(), workOn(file, allWork()))
        return { ...library, ...(await licenceIn(files, file)) }
      },
    }))
  },
}

interface Found {
  file: LibraryFile
  regions: number
  /** For how many of our drums it has a sound. */
  drums: number
  isComplete: boolean
}

async function readLibrary(file: LibraryFile, folder: Folder, textOf: (file: LibraryFile) => Promise<string>, spend: Spend): Promise<{ library: Library; regions: number; includes: Set<string> }> {
  const { listener, program } = programListener()
  const includes = await readProgram(file, folder, textOf, listener, spend)
  const samples = sampleFinder(folder, directoryOf(file.name))
  const sounds = soundsOf(program, samples.keyOf, spend)
  if (sounds.length === 0) throw new UnusableFile(`${quoted(file.name)} has no sounds.`)
  if (!samples.isAnyThere()) throw new UnusableFile(`The sound files of ${quoted(file.name)} are not in what you chose. Choose the whole library, as a zip or a folder.`)

  const library: Library = {
    name: withoutEnding(fileNameOf(file.name)),
    sounds,
    async sample(key) {
      const sample = folder.find(key)
      if (!sample) throw new UnusableFile(`${quoted(key)} is not in the library.`)
      return contentOf(sample)
    },
  }
  return { library, regions: program.regions.length, includes }
}

function sampleFinder(folder: Folder, from: string) {
  const keys = new Map<string, string>()
  let isAnyThere = false
  return {
    /** The key of a sample: the path of its file. One that is not there keeps the path that is written, for the user to see. */
    keyOf(written: string): string {
      const known = keys.get(written)
      if (known !== undefined) return known
      const path = folder.resolve(from, written)
      const file = path === null ? undefined : folder.find(path)
      if (file) isAnyThere = true
      const key = file?.name ?? path ?? written
      keys.set(written, key)
      return key
    },
    isAnyThere: () => isAnyThere,
  }
}

interface Placed extends Keys {
  region: WrittenRegion
  /** The key of its sample. null: it has no sound. */
  sample: string | null
}

function soundsOf(program: SfzProgram, keyOf: (sample: string) => string, spend: Spend): LibrarySound[] {
  const setting = settingOf(program)
  const placed = program.regions.flatMap((region): Placed[] => {
    spend(workOf(region))
    const keys = isStruck(region, setting) ? keysOf(region) : null
    if (!keys) return []
    // Looked for here and not for every key, for the paths can be long.
    const written = isSilent(region) ? null : sampleOf(region)
    spend(written?.length ?? 0)
    return [{ ...keys, region, sample: written === null ? null : keyOf(written) }]
  })
  const namesOf = namer(spend)
  const sounds: LibrarySound[] = []
  for (const stretch of stretches(placed, spend)) {
    sounds.push(...soundsOn(stretch, { setting, noteNames: program.noteNames, namesOf, spend }))
    if (sounds.length > MOST_SOUNDS) throw new UnusableFile('The SFZ program has more than 2,000 sounds.')
  }
  return sounds
}

interface Placing {
  setting: Setting
  noteNames: Map<number, string>
  namesOf: ReturnType<typeof namer>
  spend: Spend
}

/**
 * The keys cut up where a region begins or ends. A sound that lies on several keys, or on all of them, is one sound,
 * at the pitch it was recorded with if that is among them.
 */
function stretches(placed: Placed[], spend: Spend): { note: number; placed: Placed[] }[] {
  const starts = [...new Set(placed.flatMap(({ lowest, highest }) => [lowest, highest + 1]))].sort((a, b) => a - b)
  const indexOf = new Map(starts.map((start, index) => [start, index]))
  const on = starts.map((): Placed[] => [])
  for (const each of placed) {
    for (let index = indexOf.get(each.lowest)!; starts[index] <= each.highest; index++) {
      spend(1)
      on[index].push(each)
    }
  }
  return on.flatMap((regions, index) => {
    if (regions.length === 0) return []
    const [start, end] = [starts[index], starts[index + 1]]
    const note = regions.map(({ center }) => center).find((center) => center >= start && center < end) ?? start
    return [{ note, placed: regions }]
  })
}

/** The sounds on one note: one, or one for each opening of the hi-hat where its pedal chooses. */
function soundsOn({ note, placed }: { note: number; placed: Placed[] }, { setting, noteNames, namesOf, spend }: Placing): LibrarySound[] {
  const withPedals = placed.map((each) => ({ ...each, pedal: pedalOf(each.region) }))
  const starts = [...new Set([0, ...withPedals.flatMap(({ pedal }) => (pedal ? [pedal.lowest, pedal.highest + 1] : []))])].filter((start) => start >= 0 && start <= 127).sort((a, b) => a - b)

  const sounds: LibrarySound[] = []
  let before: WrittenRegion[] = []
  for (const [index, start] of starts.entries()) {
    const end = (starts[index + 1] ?? 128) - 1
    const struck = withPedals.filter(({ pedal }) => !pedal || (pedal.lowest <= start && end <= pedal.highest))
    // A region counts for each sound that it could be a part of.
    spend(withPedals.length)
    for (const { region } of struck) spend(workOf(region))
    const usual = pedalIn(setting)
    const at = usual >= start && usual <= end ? setting : withPedal(setting, (start + end) / 2)
    const playing: { region: WrittenRegion; played: Region }[] = []
    for (const { region, center, sample } of struck) {
      const played = sample === null ? null : regionOn(note, center, region, sample, at)
      if (played) playing.push({ region, played })
    }
    const regions = playing.map(({ region }) => region)
    const isSame = regions.length === before.length && regions.every((region, each) => region === before[each])
    before = regions
    if (regions.length === 0 || isSame) continue

    // A region without a sound that starts with these stops others for them.
    const groups = struck.flatMap(({ region }) => groupsOf(region).group ?? [])
    const chokedBy = regions.flatMap((region) => groupsOf(region).offBy ?? [])
    const labels = sharedBy(regions.map(labelsOf))
    sounds.push({
      id: starts.length > 1 ? `${note}:${start}` : String(note),
      ...namesOf([...new Set(playing.map(({ played }) => played.sample))], [noteNames.get(note), ...labels].filter((label) => label !== undefined), note),
      note,
      regions: playing.map(({ played }) => played),
      ...(groups.length > 0 && { chokeGroups: [...new Set(groups)] }),
      ...(chokedBy.length > 0 && { chokedBy: [...new Set(chokedBy)] }),
    })
  }
  return sounds
}

const sharedBy = ([first, ...others]: string[][]) => first.filter((label) => others.every((other) => other.includes(label)))
