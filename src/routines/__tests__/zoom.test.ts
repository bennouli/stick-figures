import { describe, expect, it } from 'vitest'
import { fitScale, fitWidthScale, higherLevel, lowerLevel, percent, ZOOM_LEVELS } from '../zoom'

/** The routine sheet's first page: 760 px wide, A4. */
const page = { width: 760, height: (760 * 297) / 210 }

describe('fitScale', () => {
  it('is the largest scale at which the whole page fits a room that is too low for it', () => {
    // A wide room, 600 px high: the height decides. 600 / 1074.857 = 0.5582…
    expect(fitScale({ width: 1132, height: 600 }, page)).toBe(0.558)
  })

  it('is decided by the width in a room that is too narrow', () => {
    // 380 / 760 = 0.5, and the page is then 537 px high in a room of 1000.
    expect(fitScale({ width: 380, height: 1000 }, page)).toBe(0.5)
  })

  it('is above full size in a room larger than the page', () => {
    expect(fitScale({ width: 2512, height: 2400 }, page)).toBe(2.232)
  })

  it('never makes the page larger than the room', () => {
    for (const room of [
      { width: 663, height: 2000 },
      { width: 2000, height: 617 },
      { width: 331, height: 331 },
    ]) {
      const scale = fitScale(room, page)
      expect(page.width * scale).toBeLessThanOrEqual(room.width)
      expect(page.height * scale).toBeLessThanOrEqual(room.height)
    }
  })

  it('is full size while the room has no size yet', () => {
    expect(fitScale({ width: 0, height: 0 }, page)).toBe(1)
    expect(fitScale({ width: 772, height: 0 }, page)).toBe(1)
    expect(fitScale({ width: 0, height: 600 }, page)).toBe(1)
  })
})

describe('fitWidthScale', () => {
  it('makes the page as wide as the room, whatever the room\'s height', () => {
    // 1132 / 760 = 1.4894…, and the page is then 1600 px high in a room of 660.
    expect(fitWidthScale({ width: 1132, height: 660 }, page)).toBe(1.489)
    expect(fitWidthScale({ width: 342, height: 528 }, page)).toBe(0.45)
    expect(fitWidthScale({ width: 696, height: 0 }, page)).toBe(0.915)
  })

  it('is smaller for a page that is wider than the sheet\'s least width', () => {
    expect(fitWidthScale({ width: 1132, height: 660 }, { width: 999, height: (999 * 297) / 210 })).toBe(1.133)
  })

  it('shows the page 1280 px wide at most, in a room wider than that', () => {
    // 1280 / 760 = 1.6842…
    expect(fitWidthScale({ width: 1280, height: 800 }, page)).toBe(1.684)
    expect(fitWidthScale({ width: 1552, height: 840 }, page)).toBe(1.684)
    expect(fitWidthScale({ width: 3000, height: 1600 }, page)).toBe(1.684)
  })

  it('never makes the page wider than the room', () => {
    for (const width of [331, 663, 1001, 1279]) expect(page.width * fitWidthScale({ width, height: 500 }, page)).toBeLessThanOrEqual(width)
  })

  it('is full size while the room has no width yet', () => {
    expect(fitWidthScale({ width: 0, height: 600 }, page)).toBe(1)
  })
})

describe('the zoom levels', () => {
  it('are 25 to 200 % in steps of 25', () => {
    expect(ZOOM_LEVELS).toEqual([25, 50, 75, 100, 125, 150, 175, 200])
  })

  it('from a scale between two levels, the next lower and the next higher are the levels around it', () => {
    expect(lowerLevel(87)).toBe(75)
    expect(higherLevel(87)).toBe(100)
  })

  it('from a level, they are the levels beside it', () => {
    expect(lowerLevel(100)).toBe(75)
    expect(higherLevel(100)).toBe(125)
  })

  it('there is no lower level at or below 25 %, and from below it the next higher is 25 %', () => {
    expect(lowerLevel(25)).toBeUndefined()
    expect(lowerLevel(12)).toBeUndefined()
    expect(higherLevel(12)).toBe(25)
    expect(higherLevel(25)).toBe(50)
  })

  it('there is no higher level at or above 200 %, and from above it the next lower is 200 %', () => {
    expect(higherLevel(200)).toBeUndefined()
    expect(higherLevel(223)).toBeUndefined()
    expect(lowerLevel(223)).toBe(200)
    expect(lowerLevel(200)).toBe(175)
  })
})

describe('percent', () => {
  it('is the scale as the whole percentage that is shown', () => {
    expect(percent(0.558)).toBe(56)
    expect(percent(1)).toBe(100)
    expect(percent(2.232)).toBe(223)
  })

  it('a fit that shows as a level steps like that level', () => {
    // 99.6 % is shown as 100 %: + must not land on the 100 % already shown.
    expect(higherLevel(percent(0.996))).toBe(125)
    expect(lowerLevel(percent(1.004))).toBe(75)
  })
})
