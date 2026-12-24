/**
 * The import of a sample library, from the choice of a file to the stored sound set. The app has one at a time. It is no
 * part of the dialog that shows it: closing that loses nothing, and what is being imported goes on (rule I8).
 */

import { toast } from 'sonner'
import type { Instrument } from '@/exercise/model'
import { createListeners } from '@/lib/listeners'
import { readableName, UnusableFile } from '../archive/files'
import { openFiles } from '../archive/open'
import { decode } from '../library/decode'
import type { Library } from '../library/library'
import { make } from '../library/make'
import { guess, type Guess, type Mapping, missingFrom } from '../library/match'
import { type Program, programsIn } from '../library/readers'
import type { SoundSet } from '../model'
import { chooseSoundSet } from '../store/chosen'
import { type Added, soundSetStore } from '../store/soundSetStore'

/** A library whose drums are being checked. */
export interface Matching {
  library: Library
  candidates: Guess['candidates']
  mapping: Mapping
  /** What the sound set will be called. */
  name: string
  /** The programs it is one of, when there are several. */
  among?: Choice
}

/** What the user chose has several programs, of which one is imported at a time (rule I2). */
export interface Choice {
  name: string
  programs: Program[]
}

export type Importing =
  | { step: 'none' }
  /** The files are being read. `name` is what the user chose. */
  | { step: 'reading'; name: string }
  /** `problem`, here and below: why what was tried last came to nothing. */
  | { step: 'program'; among: Choice; problem?: string }
  | { step: 'drums'; matching: Matching; problem?: string }
  /** `takes` is not known before the first one is begun: another tab may be importing. */
  | { step: 'making'; matching: Matching; takes?: { done: number; of: number } }
  | { step: 'failed'; problem: string }
  | { step: 'done'; set: SoundSet; ended: Exclude<Added['ended'], 'no-room'>; unreadable: string[] }

const LONGEST_NAME = 100
const NO_NAME = 'Imported sounds'
const NO_ROOM = 'There is not enough room for these sounds on this device, so nothing was kept. Remove a sound set or free some space, then try again.'
const UNKNOWN = 'Something went wrong, and nothing was kept. Try again.'

const listeners = createListeners()
let now: Importing = { step: 'none' }
/** What is under way, to be ended when the user cancels it or begins something else. */
let running = new AbortController()
/** How many show the import at this moment. */
let watching = 0

export const importing = () => now
export const subscribeToImporting = listeners.add

/** Whoever shows the import says so. While nobody does, a notice tells how it ended. */
export function watchImporting(): () => void {
  watching++
  return () => void watching--
}

function become(next: Importing) {
  now = next
  listeners.tell()
}

/** Ends what is under way. What it still gives is not used. */
function begin(): AbortSignal {
  running.abort()
  running = new AbortController()
  return running.signal
}

/** Runs one part of an import. A file that cannot be used ends it with its sentence. */
async function run(first: Importing, work: (signal: AbortSignal) => Promise<Importing>, failed: (problem: string) => Importing): Promise<void> {
  const signal = begin()
  become(first)
  let next: Importing
  try {
    next = await work(signal)
  } catch (reason) {
    if (signal.aborted) return
    if (!(reason instanceof UnusableFile)) console.error(reason)
    next = failed(reason instanceof UnusableFile ? reason.message : UNKNOWN)
  }
  if (signal.aborted) return
  become(next)
  if (watching === 0) notify(next)
}

/** What is said when an import is done, in the dialog or in a notice. */
export const importedText = ({ name }: SoundSet) => `“${name}” is imported and is used from the next Play on.`

function notify(next: Importing) {
  if (next.step === 'done') toast.success(importedText(next.set))
  else if (next.step === 'failed' || ('problem' in next && next.problem)) toast.error('The import did not work. Open Sounds to see why.')
  else toast('The library is read. Open Sounds to go on with the import.')
}

const failed = (problem: string): Importing => ({ step: 'failed', problem })

/** Reads what the user chose: the files of a folder, or one file. */
export function importFiles(chosen: File[]): Promise<void> {
  const shown = chosen[0]?.webkitRelativePath?.split('/')[0] || (chosen[0]?.name ?? 'the folder')
  return run(
    { step: 'reading', name: shown },
    async (signal) => {
      const { name, files } = await openFiles(chosen, signal)
      const programs = await programsIn(files, undefined, signal)
      signal.throwIfAborted()
      return programs.length === 1 ? { step: 'drums', matching: await matchingOf(programs[0], name, signal) } : { step: 'program', among: { name, programs } }
    },
    failed,
  )
}

/** Goes on with one of several programs (rule I2). One that cannot be used leaves the choice of another. */
export function importProgram(program: Program): Promise<void> {
  if (now.step !== 'program') return Promise.resolve()
  const { among } = now
  return run(
    { step: 'reading', name: program.name || among.name },
    async (signal) => ({ step: 'drums', matching: { ...(await matchingOf(program, among.name, signal)), among } }),
    (problem) => ({ step: 'program', among, problem }),
  )
}

async function matchingOf(program: Program, chosen: string, signal: AbortSignal): Promise<Matching> {
  const library = await program.read(signal)
  const { mapping, candidates } = guess(library)
  return { library, candidates, mapping, name: nameApart(library.name || chosen) }
}

/** A library can be imported more than once. Its name then gets a number, so that the list tells them apart. */
function nameApart(name: string): string {
  const plain = nameOf(name)
  const taken = new Set(soundSetStore().sets()?.map((set) => set.name))
  let [apart, count] = [plain, 1]
  while (taken.has(apart)) apart = `${plain} (${++count})`
  return apart
}
const nameOf = (name: string) => readableName(name.replace(/\s+/g, ' ')).trim().slice(0, LONGEST_NAME) || NO_NAME

export function backToPrograms() {
  if (now.step === 'drums' && now.matching.among) become({ step: 'program', among: now.matching.among })
}

function change(changes: Partial<Matching>) {
  if (now.step === 'drums') become({ ...now, matching: { ...now.matching, ...changes } })
}
export const renameImport = (name: string) => change({ name: name.slice(0, LONGEST_NAME) })
/** Gives a drum another sound of the library, or none (rule I6). */
export function setSoundOf(drum: Instrument, sound: string | undefined) {
  if (now.step === 'drums') change({ mapping: { ...now.matching.mapping, [drum]: sound } })
}

/** Makes the sound set and stores it. It is chosen at once: whoever imports a library wants to play with it. */
export function finishImport(): Promise<void> {
  // Everything was asked before: the store lets no other tab import from here on.
  if (now.step !== 'drums' || missingFrom(now.matching.mapping).length > 0) return Promise.resolve()
  const matching = { ...now.matching, name: nameOf(now.matching.name) }
  const again = (problem: string): Importing => ({ step: 'drums', matching, problem })
  return run(
    { step: 'making', matching },
    async (signal) => {
      let unreadable: string[] = []
      const added = await soundSetStore().add(async (keep) => {
        const onProgress = (done: number, of: number) => {
          if (!signal.aborted) become({ step: 'making', matching, takes: { done, of } })
        }
        const made = await make(matching.library, matching.mapping, { decode, keep, onProgress, signal })
        unreadable = made.unreadable
        return { ...made.set, name: matching.name }
      }, signal)
      if (added.ended === 'no-room') return again(NO_ROOM)
      if (signal.aborted) {
        // Cancelled when it was as good as stored: it goes again (rule I8).
        await soundSetStore().remove(added.set.id)
        signal.throwIfAborted()
      }
      chooseSoundSet(added.set.id)
      return { step: 'done', set: added.set, ended: added.ended, unreadable }
    },
    again,
  )
}

/** Ends the import. It leaves nothing behind (rule I8). Also puts away how the last one ended. */
export function cancelImport() {
  begin()
  become({ step: 'none' })
}
