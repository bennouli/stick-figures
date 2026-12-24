/**
 * Reads the text of an SFZ program into its headers and opcodes: comments, `#define` and `#include` are gone after it.
 * What the opcodes mean is known by `sfzRegions.ts`.
 *
 * The text is not trusted (rule I4), so everything that could go on for ever has a limit. The limits are far above what
 * the largest free kits need: about 2,400 includes, 1 MB of text and 10,000 regions for one program.
 */

import { type LibraryFile, UnusableFile } from '../archive/files'

/** The most files that include one another. */
const MOST_NESTED = 16
const MOST_INCLUDES = 20_000
/** The most text of one program, in characters, with the files counted as often as they are included. */
const MOST_TEXT = 20_000_000
/** The most text of a whole library. */
const MOST_TEXT_BYTES = 50_000_000
/** The longest line once its variables are filled in, the longest name of one, and how deep one can be in the value of another. */
const MOST_LINE = 20_000
const LONGEST_NAME = 100
const MOST_NESTED_VARIABLES = 16

/** The sound files and texts of a library, found by the paths that its programs write. */
export interface Folder {
  /**
   * The path in the library that a path in a program means, as it is seen from the folder of the program. null: it
   * leads out of the library.
   */
  resolve(from: string, path: string): string | null
  /** The file there. Case plays no part where there is no exact match: many libraries were made on Windows. */
  find(path: string): LibraryFile | undefined
}

const alike = (path: string) => path.normalize('NFC').toLowerCase()

export function folderOf(files: LibraryFile[]): Folder {
  const exact = new Map(files.map((file) => [file.name, file]))
  const loose = new Map(files.map((file) => [alike(file.name), file]))
  return {
    resolve(from, path) {
      const written = path.trim().replaceAll('\\', '/')
      if (written.startsWith('/') || /^[a-z]:/i.test(written)) return null
      const steps = from === '' ? [] : from.split('/')
      for (const step of written.split('/')) {
        if (step === '..') {
          if (steps.length === 0) return null
          steps.pop()
        } else if (step !== '' && step !== '.') steps.push(step)
      }
      return steps.join('/')
    },
    find: (path) => exact.get(path) ?? loose.get(alike(path)),
  }
}

export const directoryOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
export const fileNameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/** Reads the texts of a library, each of them once. */
export function textReader() {
  const texts = new Map<string, Promise<string>>()
  let bytes = 0
  return (file: LibraryFile): Promise<string> => {
    const known = texts.get(file.name)
    if (known) return known
    bytes += file.size
    const text = readText(file, bytes)
    texts.set(file.name, text)
    return text
  }
}

async function readText(file: LibraryFile, bytesInAll: number): Promise<string> {
  if (bytesInAll > MOST_TEXT_BYTES) throw new UnusableFile('The library has more than 50 MB of text.')
  const bytes = await file.read()
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes)
  }
  return text.replace(/\/\*[^]*?(\*\/|$)|\/\/[^\r\n]*/g, ' ')
}

/** Gets what is in a program, in its order. The names are in small letters. */
export interface Listener {
  header(name: string): void
  opcode(name: string, value: string): void
}

/** Goes through a program and all that it includes. Gives the names of the files that it includes, and how much text it was. */
export async function readProgram(program: LibraryFile, folder: Folder, textOf: (file: LibraryFile) => Promise<string>, listener: Listener): Promise<{ included: Set<string>; length: number }> {
  const variables = new Map<string, string>()
  const included = new Set<string>()
  const from = directoryOf(program.name)
  let includes = 0
  let length = 0

  const readLine = (line: string) => {
    const filled = filledIn(line, variables)
    length += filled.length
    readOpcodes(filled, listener)
  }
  const read = async (file: LibraryFile, open: LibraryFile[]): Promise<void> => {
    if (open.includes(file)) throw new UnusableFile(`“${file.name}” includes itself.`)
    if (open.length > MOST_NESTED) throw new UnusableFile(`The files of “${program.name}” include one another more than ${MOST_NESTED} deep.`)
    const text = await textOf(file)
    for (const line of text.split(/[\r\n]+/)) {
      if (length > MOST_TEXT || includes > MOST_INCLUDES) throw new UnusableFile(`“${program.name}” includes too much.`)
      let at = 0
      for (const directive of line.matchAll(DIRECTIVE)) {
        readLine(line.slice(at, directive.index))
        at = directive.index + directive[0].length
        const [, name, value, path] = directive
        if (name !== undefined) variables.set(name, value)
        if (path === undefined) continue
        includes++
        const next = fileFor(filledIn(path, variables))
        included.add(next.name)
        await read(next, [...open, file])
      }
      readLine(line.slice(at))
    }
  }

  // Every path is seen from the folder of the program, also in a file that lies elsewhere.
  const fileFor = (path: string): LibraryFile => {
    const place = folder.resolve(from, path)
    if (place === null) throw new UnusableFile(`“${program.name}” needs “${path}”, which is outside of what you chose. Choose the whole library.`)
    const file = folder.find(place)
    if (!file) throw new UnusableFile(`“${program.name}” needs “${place}”, which is not in the library.`)
    return file
  }

  await read(program, [])
  return { included, length }
}

const DIRECTIVE = /(?<!\S)#(?:define\s+\$(\w+)\s+(\S+)|include\s*"([^"]*)")/g
/** A header, or the name of an opcode. Its value goes on to the next of them, for the names of files can have spaces. */
const STATEMENT = /<([^<>]*)>|(?<![^\s>])(\w+)=/g

function readOpcodes(line: string, listener: Listener): void {
  let opcode: { name: string; at: number } | undefined
  const finish = (end: number) => opcode && listener.opcode(opcode.name, line.slice(opcode.at, end).trim())
  for (const statement of line.matchAll(STATEMENT)) {
    finish(statement.index)
    const [text, header, name] = statement
    opcode = name === undefined ? undefined : { name: name.toLowerCase(), at: statement.index + text.length }
    if (header !== undefined) listener.header(header.trim().toLowerCase())
  }
  finish(line.length)
}

/** Puts in the variables, which can stand in the middle of a name or a number: `locc$PEDAL`. */
function filledIn(line: string, variables: Map<string, string>, depth = 0): string {
  if (!line.includes('$')) return line
  if (depth > MOST_NESTED_VARIABLES) throw new UnusableFile('The variables of the SFZ program refer to one another without end.')
  let filled = ''
  let at = 0
  for (const { index, 0: text } of line.matchAll(/\$\w+/g)) {
    if (index < at) continue
    // Nothing says where a name ends. The longest that is known is meant.
    let end = Math.min(text.length, LONGEST_NAME + 1)
    while (end > 1 && !variables.has(text.slice(1, end))) end--
    if (end === 1) continue
    filled += line.slice(at, index) + filledIn(variables.get(text.slice(1, end))!, variables, depth + 1)
    if (filled.length > MOST_LINE) throw new UnusableFile('The SFZ program has a line that is too long.')
    at = index + end
  }
  return filled + line.slice(at)
}
