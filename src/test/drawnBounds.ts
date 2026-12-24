import type { AlphaTabBounds } from '../playback/drawnNotation'

/** A beat as a test writes it: its tick in the bar in alphaTab's 960 per quarter, and the middle of its note heads. */
type WrittenBeat = { tick: number; x: number } & Partial<AlphaTabBounds['staffSystems'][number]['bars'][number]['bars'][number]['beats'][number]['beat']>

export interface WrittenBar {
  x: number
  w: number
  beats: WrittenBeat[]
}

/** How high a line of music is, and how far apart two of them begin. The staff is 40 px high and in the middle of its line. */
export const LINE = 100

/**
 * What alphaTab says of a drawing with these lines of music, each a list of its bars. It does not run in jsdom,
 * so a test says where everything is.
 */
export function drawnBounds(lines: WrittenBar[][]): AlphaTabBounds {
  let index = 0
  return {
    staffSystems: lines.map((bars, line) => ({
      visualBounds: { x: 0, y: line * LINE, w: 400, h: LINE },
      bars: bars.map(({ x, w, beats }) => ({
        index: index++,
        lineAlignedBounds: { x, y: line * LINE + 30, w, h: 40 },
        bars: [
          {
            beats: beats.map(({ tick, x: onNotesX, ...beat }) => ({
              onNotesX,
              realBounds: { x: x + 5, y: 0, w: 10, h: 10 },
              beat: { displayStart: tick, graceType: 0, isRest: false, ...beat },
            })),
          },
        ],
      })),
    })),
  }
}

/** A bar of four quarters, 100 px wide: the first is 20 px into it, and each is 20 px from the last. */
export const quarters = (x: number): WrittenBar => ({ x, w: 100, beats: [0, 1, 2, 3].map((beat) => ({ tick: beat * 960, x: x + 20 + beat * 20 })) })
