/** Which sound of a library belongs to which of our drums (rule I5). */

import { type Instrument, KIT } from '@/exercise/model'
import type { SoundSet } from '../model'
import { soundFor } from '../standIns'
import type { Library, LibrarySound } from './library'
import { isUnfit, type Meaning, meaningOf, meaningOfCode, meaningOfPath, UNFIT } from './words'

/** The id of the sound that each drum has. A drum that is not here has none, and gets its stand-in. */
export type Mapping = Partial<Record<Instrument, string>>

export interface Guess {
  mapping: Mapping
  /** The sounds that come into question for each drum, the likeliest first. Any other sound can be chosen as well. */
  candidates: Record<Instrument, string[]>
}

const DRUMS = Object.keys(KIT) as Instrument[]
type Tom = 'tomHigh' | 'tomMid' | 'tomFloor'
type Single = Exclude<Instrument, Tom>

/** The notes of General MIDI for each drum, the best first. It has none for a rimshot and a half-open hi-hat; these are where most libraries put them. */
const NOTES: Record<Single, number[]> = {
  kick: [36, 35],
  hihatPedal: [44],
  snare: [38, 40],
  snareRim: [40],
  snareCrossStick: [37],
  hihat: [42],
  hihatHalf: [46],
  hihatOpen: [46, 26],
  ride: [51, 59],
  rideBell: [53],
  crash: [49, 57],
  crash2: [57, 49],
  splash: [55],
  china: [52],
}
/** What a note says when the name says nothing. */
const DRUM_ON: Record<number, Meaning['drum']> = {
  26: 'hihatOpen', 35: 'kick', 36: 'kick', 37: 'snareCrossStick', 38: 'snare', 40: 'snare', 41: 'tom', 42: 'hihat', 43: 'tom', 44: 'hihatPedal', 45: 'tom',
  46: 'hihatOpen', 47: 'tom', 48: 'tom', 49: 'crash', 50: 'tom', 51: 'ride', 52: 'china', 53: 'rideBell', 55: 'splash', 57: 'crash', 59: 'ride',
}
/** The toms of General MIDI by height, as `Meaning.height` has them. */
const HEIGHT_ON: Record<number, number> = { 50: 1, 48: 2, 47: 3, 45: 4, 43: 6, 41: 7 }

/** Drums that are heard for one another when a name is wrong or odd, so that each is offered the others. */
const RELATED: Instrument[][] = [
  ['kick'],
  ['snare', 'snareRim', 'snareCrossStick'],
  ['hihat', 'hihatHalf', 'hihatOpen', 'hihatPedal'],
  ['tomHigh', 'tomMid', 'tomFloor'],
  ['ride', 'rideBell', 'crash', 'crash2', 'splash', 'china'],
]

interface Read extends Meaning {
  id: string
  /** Its note, where the library's notes can be trusted. */
  note?: number
  /** It is one recording, for every stroke. */
  isSingle: boolean
}

export function guess(library: Library): Guess {
  const read = readAll(library.sounds)
  const isDrum = (drum: Meaning['drum']) => (sound: Read) => sound.drum === drum

  const ranked = Object.fromEntries(DRUMS.map((drum) => [drum, [] as Read[]])) as Record<Instrument, Read[]>
  for (const drum of DRUMS.filter((each) => each in NOTES) as Single[]) ranked[drum] = read.filter(isDrum(drum)).sort(byLikeness(drum))
  const crashes = cymbals(ranked.crash)
  const toms = tomSet(read.filter(isDrum('tom')))
  // Each crash first with the sounds of its own cymbal, then the other's.
  ranked.crash = crashes.flat()
  ranked.crash2 = [...(crashes[1] ?? []), ...crashes.filter((_, index) => index !== 1).flat()]
  for (const drum of RELATED[3] as Tom[]) ranked[drum] = nearestFirst(toms.all, toms.chosen[drum])

  const mapping: Mapping = {}
  for (const drum of DRUMS) {
    const best = drum === 'crash2' ? crashes[1]?.[0] : drum in NOTES ? ranked[drum][0] : toms.chosen[drum as Tom]
    if (best && best.distance < UNFIT) mapping[drum] = best.id
  }
  const candidates = Object.fromEntries(
    DRUMS.map((drum) => {
      const related = RELATED.find((group) => group.includes(drum))!.flatMap((other) => ranked[other])
      return [drum, [...new Set([...ranked[drum], ...related].map(({ id }) => id))]]
    }),
  ) as Guess['candidates']
  return { mapping, candidates }
}

/** What each sound is by its type, else its name, else its note. A name that says something else beats the note. */
function readAll(sounds: LibrarySound[]): Read[] {
  const named = sounds.map((sound) => ({ sound, meaning: meaningByName(sound) }))
  const trusted = canTrustNotes(named)
  return named.flatMap(({ sound, meaning }) => {
    const note = trusted ? sound.note : undefined
    const names = [sound.name, ...(sound.otherNames ?? [])]
    const found = meaning ? withNote(meaning, note) : (meaningOfNote(note, names) ?? names.map(meaningOfCode).find((each) => each !== null))
    return found ? [{ ...found, id: sound.id, note, isSingle: sound.regions.length < 2 }] : []
  })
}

/** The first of its names that says what it is, or the first that at least says something. */
function meaningByName({ type, name, otherNames = [] }: LibrarySound): Meaning | null {
  const own = [type, name].filter((text) => text !== undefined).map(meaningOf)
  // A sound whose own name says nothing comes after one whose name does.
  const others = otherNames.map(meaningOfPath).map((meaning) => meaning && { ...meaning, distance: meaning.distance + 0.5 })
  const meanings = [...own, ...others].filter((meaning) => meaning !== null)
  return meanings.find((meaning) => !meaning.isVague) ?? meanings[0] ?? null
}

/**
 * Some libraries number their sounds from 36 on, or give all of them the same note. Their notes say nothing. The others
 * agree with the names more often than not.
 */
function canTrustNotes(named: { sound: LibrarySound; meaning: Meaning | null }[]): boolean {
  if (new Set(named.map(({ sound }) => sound.note)).size < 2) return false
  const both = named.filter(({ sound, meaning }) => meaning && sound.note !== undefined && sound.note in DRUM_ON)
  return both.filter(({ sound, meaning }) => DRUM_ON[sound.note!] === meaning!.drum).length * 2 >= both.length
}

function meaningOfNote(note: number | undefined, names: string[]): Meaning | null {
  const drum = note === undefined ? undefined : DRUM_ON[note]
  return drum ? { drum, distance: names.some(isUnfit) ? UNFIT : 0.5 } : null
}

/** Where a name leaves open how open a hi-hat is, or how a rim is struck, the note can tell. */
function withNote(meaning: Meaning, note: number | undefined): Meaning {
  const drum = note === undefined ? undefined : DRUM_ON[note]
  const isTold = meaning.drum === 'snareRim' ? drum === 'snareCrossStick' : drum === 'hihatOpen' || drum === 'hihatPedal'
  return drum && meaning.isVague && isTold ? { ...meaning, drum } : meaning
}

/** The plain sound on the usual note first. Another note counts more than being struck at the edge, and less than being another sound. */
const costOf = (sound: Read, drum: Single) => sound.distance + (sound.note === undefined || NOTES[drum].includes(sound.note) ? 0 : 1.5)
const byLikeness = (drum: Single) => (a: Read, b: Read) =>
  costOf(a, drum) - costOf(b, drum) || rankOf(a.note, NOTES[drum]) - rankOf(b.note, NOTES[drum]) || numberOf(a) - numberOf(b) || Number(a.isSingle) - Number(b.isSingle)
/** "Snare" comes with "Snare 1", before "Snare 2". */
const numberOf = ({ number = 1 }: Read) => number
const rankOf = (note: number | undefined, notes: number[]) => (note !== undefined && notes.includes(note) ? notes.indexOf(note) : notes.length)

/** Without a size it is the plain one and comes first, unless it is on another note than crashes are: it can be a special one. */
const inchesFor = ({ inches, note }: Read) => inches ?? (note === undefined || NOTES.crash.includes(note) ? 0 : 99)

/**
 * The crash cymbals, each with its sounds, the best first. A cymbal struck in two ways is one: it takes a number, a
 * size, a side or the note of the second crash to be another. Their order is that of the numbers, the sizes, then the notes.
 */
function cymbals(crashes: Read[]): Read[][] {
  const groups = new Map<string, Read[]>()
  for (const sound of crashes) {
    const which = [sound.number, sound.inches, sound.side].join(' ')
    const group = groups.get(which)
    if (group) group.push(sound)
    else groups.set(which, [sound])
  }
  const apart = [...groups.values()].flatMap((group) => {
    const hasFirst = group.some(({ note }) => note === 49)
    const isSecond = ({ note }: Read) => hasFirst && note === 57
    return [group.filter((sound) => !isSecond(sound)), group.filter(isSecond)].filter(({ length }) => length > 0)
  })
  return apart.sort(
    ([a], [b]) =>
      a.distance - b.distance ||
      numberOf(a) - numberOf(b) ||
      inchesFor(a) - inchesFor(b) ||
      rankOf(a.note, NOTES.crash) - rankOf(b.note, NOTES.crash),
  )
}

/** The toms from high to low, and which three of them are ours: the first, the last, and the one in the middle. */
function tomSet(toms: Read[]): { all: Read[]; chosen: Partial<Record<Tom, Read>> } {
  const plain = toms.filter(({ distance }) => distance < UNFIT)
  // Sizes tell the order only when every tom has one.
  const allSized = plain.every(({ inches }) => inches !== undefined)
  const heightOf = (tom: Read) => {
    if (allSized) return tom.inches!
    if (tom.height !== undefined) return tom.height + (tom.number ?? 0) / 100
    if (tom.number !== undefined) return 1 + tom.number / 2
    return HEIGHT_ON[tom.note ?? 0] ?? 3
  }
  plain.sort((a, b) => heightOf(a) - heightOf(b) || a.distance - b.distance)
  const all = [...plain, ...toms.filter(({ distance }) => distance >= UNFIT)]

  // One of each height: a tom that is struck in two ways, or lies on two notes, is one tom.
  const set = plain.filter((tom, index) => index === 0 || heightOf(tom) !== heightOf(plain[index - 1]))
  if (set.length === 0) return { all, chosen: {} }
  if (set.length === 1) return { all, chosen: { [aloneAs(set[0])]: set[0] } }
  const between = set.slice(1, -1)
  const mid = between.find(({ height }) => !allSized && height === 3) ?? set[Math.floor((set.length - 1) / 2)]
  return { all, chosen: { tomHigh: set[0], tomFloor: set.at(-1), ...(between.length > 0 && { tomMid: mid }) } }
}

const aloneAs = ({ height = 1 }: Read): Tom => (height >= 5 ? 'tomFloor' : height > 2 ? 'tomMid' : 'tomHigh')

/** For choosing another tom: the neighbours of the chosen one first, and rims and the like last. */
function nearestFirst(toms: Read[], chosen: Read | undefined): Read[] {
  if (!chosen) return toms
  const at = toms.indexOf(chosen)
  return toms
    .map((tom, index) => ({ tom, isUnfit: tom.distance >= UNFIT, away: Math.abs(index - at) }))
    .sort((a, b) => Number(a.isUnfit) - Number(b.isUnfit) || a.away - b.away)
    .map(({ tom }) => tom)
}

/** A sound set is no use without these, and nothing stands in for them (rule I6). */
export const missingFrom = (mapping: Mapping): Instrument[] => (['kick', 'snare'] as const).filter((drum) => mapping[drum] === undefined)

/** Whose sound each drum will be played with: its own, that of its stand-in (rule S8), or none. */
export function playedWith(mapping: Mapping): Record<Instrument, Instrument | null> {
  const layers = [{ upTo: 127, takes: [{ sample: '', gain: 1, seconds: 0, channels: 1 as const }] }]
  const has = DRUMS.filter((drum) => mapping[drum] !== undefined)
  const set: SoundSet = { id: '', name: '', drums: Object.fromEntries(has.map((drum) => [drum, { layers }])) }
  return Object.fromEntries(DRUMS.map((drum) => [drum, soundFor(set, drum)?.drum ?? null])) as Record<Instrument, Instrument | null>
}
