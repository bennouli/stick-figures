/** Which of a sound's regions are kept, decided before anything is decoded (rule I7). */

import type { LibrarySound, Region } from './library'

const MOST_LAYERS = 4
const MOST_TAKES = 3

export interface PlannedLayer {
  /** The highest velocity it is for. */
  upTo: number
  /** For each take the regions that sound together. */
  takes: Region[][]
}

/** The layers of a sound and their takes, at most so many of each. */
export function plan(sound: LibrarySound): PlannedLayer[] {
  // A region whose turn or chance never comes is not there.
  const regions = sound.regions.filter(({ turn, chance }) => (!turn || (turn.at >= 0 && turn.at < turn.of)) && (!chance || chance.from < chance.below))
  return spread(layersOf(regions), MOST_LAYERS)
    .map((layer) => ({ upTo: layer.upTo, takes: takesOf(layer.regions, MOST_TAKES) }))
    .filter(({ takes }) => takes.length > 0)
}

interface VelocityRange {
  upTo: number
  regions: Region[]
}

const rangeOf = ({ velocities: [lowest, highest] = [1, 127] }: Region) => [Math.max(1, lowest), Math.min(127, highest)]

/**
 * The velocities cut up where a region begins or ends, so that within each part every stroke gets the same regions. The
 * microphones of a drum need not change at the same velocities.
 */
function layersOf(regions: Region[]): VelocityRange[] {
  const tops = new Set(regions.flatMap((region) => [rangeOf(region)[0] - 1, rangeOf(region)[1]]))
  const layers: VelocityRange[] = []
  for (const upTo of [...tops].sort((a, b) => a - b)) {
    const playing = regions.filter((region) => rangeOf(region)[0] <= upTo && upTo <= rangeOf(region)[1])
    if (playing.length > 0) layers.push({ upTo, regions: playing })
  }
  // Nothing may be left out at the top: the hardest stroke gets the hardest layer.
  const last = layers.at(-1)
  if (last) last.upTo = 127
  return layers
}

/** At most `most` layers: the loudest, and those that end nearest to where they would if the velocities were shared out evenly. */
function spread(layers: VelocityRange[], most: number): VelocityRange[] {
  if (layers.length <= most) return layers
  const chosen: VelocityRange[] = []
  let from = 0
  for (let index = 0; index < most - 1; index++) {
    const wanted = (127 * (index + 1)) / most
    // Enough have to be left for the layers still to be chosen.
    const open = layers.slice(from, layers.length - (most - 1 - index))
    const nearest = open.reduce((best, layer) => (Math.abs(layer.upTo - wanted) < Math.abs(best.upTo - wanted) ? layer : best))
    chosen.push(nearest)
    from = layers.indexOf(nearest) + 1
  }
  return [...chosen, layers.at(-1)!]
}

/** The first different sets of regions that strokes in a row, or by chance, would get. */
function takesOf(regions: Region[], most: number): Region[][] {
  const turns = ascending(regions.map(({ turn }) => turn?.at ?? 0))
  const chances = ascending(regions.map(({ chance }) => chance?.from ?? 0))
  const takes = new Map<string, Region[]>()
  for (const chance of chances) {
    for (const turn of turns) {
      const playing = regions.filter((region) => isTurnOf(region, turn) && isChanceOf(region, chance))
      if (playing.length > 0) takes.set(playing.map((region) => regions.indexOf(region)).join(' '), playing)
      if (takes.size === most) return [...takes.values()]
    }
  }
  return [...takes.values()]
}

const ascending = (values: number[]) => [...new Set(values)].sort((a, b) => a - b)
const isTurnOf = ({ turn }: Region, stroke: number) => !turn || stroke % turn.of === turn.at
const isChanceOf = ({ chance }: Region, at: number) => !chance || (chance.from <= at && at < chance.below)
