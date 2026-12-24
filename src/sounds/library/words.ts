/**
 * What the name of a sound says about the drum it is. The words are those of the libraries in docs/research on the branch
 * research/drum-sample-library-formats, and of General MIDI.
 */

import type { Instrument } from '@/exercise/model'

export interface Meaning {
  /** Toms are told apart as a set, so a name only says that it is one. 'other': none of our drums, such as a cowbell. */
  drum: Instrument | 'tom' | 'other'
  /** How far it is from the plain sound of the drum. `UNFIT` and more is never chosen for the user. */
  distance: number
  /** Which one it is of several: "Crash 2". */
  number?: number
  side?: 'left' | 'right'
  /** The size of the drum, in inches. */
  inches?: number
  /** For a tom, where its name puts it: 1 is the highest, 8 the lowest. */
  height?: number
  /** A hi-hat whose name does not say how open it is, or a snare's rim that may be a rimshot or a cross-stick. */
  isVague?: boolean
}

/** A choked cymbal, a roll or the rim of a tom is no stand-in for the plain sound. */
export const UNFIT = 9

const OTHER =
  /stick ?clicks?|clap|cow ?bell|tambourin|shaker|maraca|conga|bongo|timbale|agogo|cabasa|guiro|clave|wood ?block|triangle|whistle|cuica|vibra ?slap|\bslap|sleigh|bell ?(chime|tree)|chimes?\b|tumba|roto ?toms?|metronome|gong|stool|\bclicks?\b|\btrash|\bstack|\bfx\b/
const KICK = /kick|\bkik\b|bass ?drum|\bbd\b|\bkdrum|\bkck\b/
const SNARE = /snare|\bsnr?\b|\bsd\b|\brims?\b|rim ?(shot|click|tap)|(side|cross|\bx|\bs) ?stick|\bsticks?\b|stick ?shot/
const HIHAT = /hi ?hat|\bh?hats?\b|\b[cop]?hh[cop]?\b|\bcld\b|\bpdl\b/
const TOM = /\b(floor|flr|rack|hi|high|lo|low|mid|small|medium|large|big|[hlmfr])?toms?(hi|high|lo|low|mid|floor)?\b|\b(low|high|lo|hi)?floor\b/
const CYMBAL = /\b(flat|bell)?rides?|crash|\bcrsh\b|splash|china|chinese|cymbals?\b|\bcymb?\b/
/** Alone it is the ride's. With any other drum it says how that one is struck. */
const BELL = /\br?bells?\b/

const FAMILIES = [
  ['other', OTHER],
  ['kick', KICK],
  ['snare', SNARE],
  ['hihat', HIHAT],
  ['tom', TOM],
  ['cymbal', CYMBAL],
] as const
type Family = (typeof FAMILIES)[number][0]

/** What is longer is no name, and libraries have fewer folders in one another. What is beyond is not looked at (rule I4). */
const LONGEST = 200
const MOST_FOLDERS = 8

/** What the path of a file says. The file comes before its folders: "snare/rimshot.wav" is a rimshot. */
export const meaningOfPath = (path: string): Meaning | null =>
  meaningIn(
    path
      .replace(/\.\w{3,4}$/, '')
      .split('/')
      .slice(-MOST_FOLDERS)
      .map(wordsOf)
      .reverse(),
  )

/** What a name says. null: nothing about a drum. */
export const meaningOf = (name: string): Meaning | null => meaningIn([wordsOf(name)])

/** Whether a name says that it is not the plain sound of a drum, whichever drum that is. */
export const isUnfit = (name: string) => distanceOf(wordsOf(name)) >= UNFIT

function meaningIn(parts: string[]): Meaning | null {
  for (const [index, part] of parts.entries()) {
    const found = familyIn(part)
    if (!found) continue
    const nearer = parts.slice(0, index + 1)
    const meaning = inFamily(found.family, nearer)
    const inches = inchesIn(part)
    const after = /^[a-z]* ?([1-9])(?!\d)/.exec(part.slice(found.end))
    const side = /\b(l|left)\b/.test(part) ? 'left' : /\b(r|right)\b/.test(part) ? 'right' : undefined
    return {
      ...meaning,
      ...(after && { number: Number(after[1]) }),
      ...(side && { side }),
      ...(inches !== undefined && { inches }),
      ...(found.family === 'tom' && heightOf(nearer)),
    }
  }
  return null
}

/** The words of a name in small letters, with one space between them: "HHOpen_01" is "hh open 01". */
function wordsOf(name: string): string {
  return (
    name
      .slice(0, LONGEST)
      // The number of a note or of a recording before the name: "47-Pearl13Tom2". Not where it is the only number, "13-Tom",
      // or comes again: then it is a size, "18-Crash-SABIAN-18".
      .replace(/^(\d+)[-_](?=.*\d)(?!.*(?<!\d)\1(?!\d))/, '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
      .replace(/(\d) ?("|''|”|in(ch(es)?)?(?![a-z]))/gi, '$1 inch ')
      .replace(/(\d)([a-z])/gi, '$1 $2')
      .replace(/([a-z])(\d)/gi, '$1 $2')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      // What a microphone stood at is not what was struck: "kickmic_snare", "HatMic".
      .replace(/\b([a-z]+ )?mics?\b|\b[a-z]+mics?\b/g, ' ')
      .replace(/ +/g, ' ')
      .trim()
  )
}

/** The drum that is named first: in "snare kdrum" the second is the microphone, and "hats crash" is a hi-hat. */
function familyIn(words: string): { family: Family; end: number } | null {
  let first: { family: Family; at: number; end: number } | null = null
  for (const [family, pattern] of FAMILIES) {
    const match = pattern.exec(words)
    if (match && (!first || match.index < first.at)) first = { family, at: match.index, end: match.index + match[0].length }
  }
  if (first) return first
  const bell = BELL.exec(words)
  return bell && { family: 'cymbal', end: bell.index + bell[0].length }
}

function inFamily(family: Family, parts: string[]): Meaning {
  const all = parts.join(' ')
  const distance = distanceOf(all)
  if (family === 'other') return { drum: 'other', distance: UNFIT }
  if (family === 'kick') return { drum: 'kick', distance: distance + (/pedal/.test(all) ? 3 : 0) }
  if (family === 'tom') return { drum: 'tom', distance: distance + (/\brim|edge|click|stick|shot/.test(all) ? UNFIT : 0) }
  if (family === 'snare') return snare(all, distance)
  if (family === 'hihat') return hihat(parts, distance)
  return cymbal(all, distance)
}

/** How far the way it is struck is from the plain one. */
function distanceOf(words: string): number {
  if (/chok|\bchk\b|\bmuted?\b|flam|\bdrags?\b|\bruffs?\b|\brolls?\b|\bstir|\breturn|groan|\bgrab/.test(words)) return UNFIT
  if (/\boff\b(?! cent)|\brest\b|whisker|brush|scratch|revers/.test(words)) return 3
  if (/edge|shank|off ?cent|sizzle/.test(words)) return 1
  return 0
}

function snare(words: string, distance: number): Meaning {
  if (/(side|cross|\bx|\bs) ?stick|\bss\b|stick ?shot|snare ?stick|rim ?(click|tap)|snare side$/.test(words)) return { drum: 'snareCrossStick', distance }
  if (/rim ?shot|\brims\b/.test(words)) return { drum: 'snareRim', distance }
  if (/\brim\b/.test(words)) return { drum: 'snareRim', distance: distance + 1, isVague: true }
  if (/\bsticks?\b/.test(words)) return { drum: 'snareCrossStick', distance: distance + 1 }
  return { drum: 'snare', distance }
}

function hihat(parts: string[], distance: number): Meaning {
  for (const words of parts) {
    const isOpen = /open|\bopn?\b|\bohh\b|\bhho\b/.test(words)
    const isClosed = /clos|\bcl(s?d)?\b|tight|\btc\b|\bchh\b|\bhhc\b/.test(words)
    // Opened with the foot it rings, and is no pedal hi-hat.
    if (/foot|pedal|\bpe?dl?\b|\bchi(c?k)\b|\bphh\b|\bhhp\b/.test(words)) return { drum: 'hihatPedal', distance: distance + (isOpen || /spl|crash/.test(words) ? 3 : 0) }
    if (/half|semi|\bho\b/.test(words)) return { drum: 'hihatHalf', distance }
    if (/loose|quarter|\bqo\b|\blc\b/.test(words) || (isOpen && isClosed)) return { drum: 'hihatHalf', distance: distance + 1 }
    if (isOpen) return { drum: 'hihatOpen', distance }
    if (/swish/.test(words)) return { drum: 'hihatOpen', distance: distance + 1 }
    if (isClosed) return { drum: 'hihat', distance: distance + (/crash|\bbell\b|shack/.test(words) ? 3 : 0) }
  }
  return { drum: 'hihat', distance: distance + (/crash|splash|\bbell\b/.test(parts.join(' ')) ? 3 : 1), isVague: true }
}

function cymbal(words: string, distance: number): Meaning {
  if (/china|chinese/.test(words)) return { drum: 'china', distance }
  if (/splash/.test(words)) return { drum: 'splash', distance }
  const ride = words.search(/ride|\brd\b/)
  const crash = words.search(/crash|\bcrsh\b/)
  // A cymbal for both, or one struck as if it were the other.
  const mixed = ride >= 0 && crash >= 0 ? 2 : 0
  const isBell = /bell|\bcup\b|\bbl\b/.test(words)
  if (isBell && (ride >= 0 || crash < 0)) return { drum: 'rideBell', distance: distance + mixed }
  if (ride >= 0 && (crash < 0 || ride < crash)) return { drum: 'ride', distance: distance + mixed }
  // Its bell is further from the plain sound than its edge, even when the edge is on another note than usual.
  if (crash >= 0) return { drum: 'crash', distance: distance + mixed + (isBell ? 3 : 0) }
  return { drum: 'crash', distance: distance + 2 }
}

/** The size of a drum in its name, where it can be one: "12 inch", "13x9", "Tom 10", "16 floor tom". */
function inchesIn(words: string): number | undefined {
  const sizes = [
    ...[...words.matchAll(/\b(\d+) inch/g)].map(([, size]) => Number(size)),
    // Width and depth come in either order, and the depth is hardly ever more.
    ...[...words.matchAll(/\b(\d+) x (\d+)\b/g)].map(([, one, other]) => Math.max(Number(one), Number(other))),
    ...[...words.matchAll(/\b(\d+) (?=(floor |rack )?tom|crash|ride|splash|china)/g)].map(([, size]) => Number(size)),
    ...[...words.matchAll(/(?:tom|crash|ride|splash|china) (\d+)\b/g)].map(([, size]) => Number(size)),
  ]
  return sizes.find((size) => size >= 6 && size <= 26)
}

const HEIGHTS: [RegExp, number][] = [
  [/(high|hi) ?floor/, 6],
  [/(low|lo) ?floor/, 8],
  [/floor|\bflr?\b|\bftom/, 7],
  [/(high|hi) ?mid/, 2],
  [/(low|lo) ?mid/, 4],
  [/mid|\bmed|\bmtom/, 3],
  [/low|\blo\b|\b(lo|l)tom|tomlo|large|\bbig/, 5],
  [/high|\bhi\b|\b(hi|h)tom|tomhi|small/, 1],
  [/rack|\brtom/, 2],
]

function heightOf(parts: string[]): { height?: number } {
  for (const words of parts) {
    const found = HEIGHTS.find(([pattern]) => pattern.test(words))
    if (found) return { height: found[1] }
  }
  return {}
}

/** The short codes of drum machines. "oh" is also a microphone above the drums, so they are the last thing to go by. */
const CODES: Record<string, Meaning> = {
  ch: { drum: 'hihat', distance: 0 },
  oh: { drum: 'hihatOpen', distance: 0 },
  ht: { drum: 'tom', distance: 0, height: 1 },
  mt: { drum: 'tom', distance: 0, height: 3 },
  lt: { drum: 'tom', distance: 0, height: 5 },
  cr: { drum: 'crash', distance: 0 },
  rd: { drum: 'ride', distance: 0 },
  rs: { drum: 'snareRim', distance: 0 },
  cb: { drum: 'other', distance: UNFIT },
  cp: { drum: 'other', distance: UNFIT },
}

export function meaningOfCode(name: string): Meaning | null {
  const words = wordsOf(name.replace(/\.\w+$/, '').replaceAll('/', ' ')).split(' ')
  return words.map((word) => (Object.hasOwn(CODES, word) ? CODES[word] : null)).findLast((meaning) => meaning !== null) ?? null
}
