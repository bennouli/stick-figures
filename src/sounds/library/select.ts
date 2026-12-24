/** Which of a sound's regions are kept, decided before anything is decoded (rule I7). */

import { quoted, UnusableFile } from '../archive/files'
import type { LibrarySound, Region } from './library'

const MOST_LAYERS = 4
const MOST_TAKES = 3
/** How many regions a stroke may get. Each of them is decoded and mixed. The largest free libraries have 15, which are their microphones. */
const MOST_AT_ONCE = 64
/** Velocities that are no further apart are about as strong. */
const NEAR = 2

export interface PlannedLayer {
  /** The highest velocity it is for. */
  upTo: number
  /** For each take the regions that sound together. */
  takes: Region[][]
}

/**
 * The layers of a sound and their takes, at most so many of each. A hostile library can have 100,000 regions in one
 * sound, so each step here goes through them a fixed number of times.
 */
export function plan(sound: LibrarySound): PlannedLayer[] {
  // A region whose turn or chance never comes is not there.
  const regions = sound.regions.filter(({ turn, chance }) => (!turn || (turn.at >= 0 && turn.at < turn.of)) && (!chance || Math.max(0, chance.from) < Math.min(1, chance.below)))
  const takesAt = (velocity: number, most: number) => {
    const takes = takesOf(regions.filter((region) => isFor(region, velocity)), most)
    if (takes.some(({ length }) => length > MOST_AT_ONCE)) throw new UnusableFile(`${quoted(sound.name)} plays more than ${MOST_AT_ONCE} samples at once.`)
    return takes
  }
  const parts = partsOf(regions)
  return spread(parts, MOST_LAYERS).map((part) => {
    const takes = takesAt(part.upTo, MOST_TAKES)
    if (takes.length === 1) {
      for (const { upTo } of neighboursOf(part, parts)) {
        const [take] = takesAt(upTo, 1)
        if (takes.length < MOST_TAKES && !takes.some((other) => hasSameSamples(other, take))) takes.push(take)
      }
    }
    // Nothing may be left out at the top: the hardest stroke gets the hardest layer.
    return { upTo: part === parts.at(-1) ? 127 : part.upTo, takes }
  })
}

/** Velocities at which every stroke gets the same regions, both ends included. */
interface Part {
  from: number
  upTo: number
}

/**
 * The parts from which a layer without other takes can have them, the nearest first. Some libraries have a recording
 * for each velocity and none for turns. Those side by side are about as strong, so they are the turns. Where a recording
 * is for more velocities than that, its neighbour is another strength.
 */
function neighboursOf(part: Part, parts: Part[]): Part[] {
  if (part.upTo - part.from > NEAR) return []
  const away = ({ upTo }: Part) => Math.abs(upTo - part.upTo)
  return parts.filter((other) => other !== part && other.from >= part.upTo - NEAR && other.upTo <= part.upTo + NEAR).sort((a, b) => away(a) - away(b))
}

/** Strokes have whole velocities. What a library says in between makes no difference. */
const lowestOf = ({ velocities }: Region) => (velocities ? Math.max(1, Math.ceil(velocities[0])) : 1)
const highestOf = ({ velocities }: Region) => (velocities ? Math.min(127, Math.floor(velocities[1])) : 127)
const isFor = (region: Region, velocity: number) => lowestOf(region) <= velocity && velocity <= highestOf(region)

/**
 * The velocities cut up where a region begins or ends, without the parts that have no sound. The microphones of a drum
 * need not change at the same velocities.
 */
function partsOf(regions: Region[]): Part[] {
  const [begins, ends] = [new Array<number>(129).fill(0), new Array<number>(129).fill(0)]
  for (const region of regions) {
    // Also when one of them is no number.
    if (!(lowestOf(region) <= highestOf(region))) continue
    begins[lowestOf(region)]++
    ends[highestOf(region)]++
  }
  const parts: Part[] = []
  let playing = 0
  let from = 1
  for (let velocity = 1; velocity <= 127; velocity++) {
    playing += begins[velocity]
    if (ends[velocity] === 0 && begins[velocity + 1] === 0) continue
    if (playing > 0) parts.push({ from, upTo: velocity })
    playing -= ends[velocity]
    from = velocity + 1
  }
  return parts
}

/** At most `most` parts for layers: the loudest, and those that end nearest to where they would if the velocities were shared out evenly. */
function spread(parts: Part[], most: number): Part[] {
  if (parts.length <= most) return parts
  const chosen: Part[] = []
  let from = 0
  for (let index = 0; index < most - 1; index++) {
    const wanted = (127 * (index + 1)) / most
    // Enough have to be left for the layers still to be chosen.
    const open = parts.slice(from, parts.length - (most - 1 - index))
    const nearest = open.reduce((best, part) => (Math.abs(part.upTo - wanted) < Math.abs(best.upTo - wanted) ? part : best))
    chosen.push(nearest)
    from = parts.indexOf(nearest) + 1
  }
  return [...chosen, parts.at(-1)!]
}

/**
 * The first different sets of regions that strokes in a row, or by chance, would get. Only strokes at which one of the
 * regions begins are looked at. No region plays before it begins, so each of those strokes has a set of its own, and
 * after `most` of them there are enough.
 */
function takesOf(regions: Region[], most: number): Region[][] {
  const takes: Region[][] = []
  for (const chance of firstOf(regions.map(chanceOf), most)) {
    const possible = regions.filter((region) => isChanceOf(region, chance))
    for (const turn of firstOf(possible.map(turnOf), most)) {
      const playing = possible.filter((region) => isTurnOf(region, turn))
      if (playing.length > 0 && !takes.some((take) => isSame(take, playing))) takes.push(playing)
      if (takes.length === most) return takes
    }
  }
  return takes
}

/** The lowest `most` different values, in their order. */
function firstOf(values: number[], most: number): number[] {
  const first: number[] = []
  while (first.length < most) {
    const last = first.at(-1) ?? -Infinity
    const next = values.reduce((lowest, value) => (value > last && value < lowest ? value : lowest), Infinity)
    if (next === Infinity) break
    first.push(next)
  }
  return first
}

const turnOf = ({ turn }: Region) => turn?.at ?? 0
const chanceOf = ({ chance }: Region) => Math.max(0, chance?.from ?? 0)
const isTurnOf = ({ turn }: Region, stroke: number) => !turn || stroke % turn.of === turn.at
const isChanceOf = ({ chance }: Region, at: number) => !chance || (chance.from <= at && at < chance.below)
const isSame = (one: Region[], other: Region[]) => one.length === other.length && one.every((region, index) => region === other[index])
const hasSameSamples = (one: Region[], other: Region[]) => one.length === other.length && one.every(({ sample }, index) => sample === other[index].sample)
