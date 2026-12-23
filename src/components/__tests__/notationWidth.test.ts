import { describe, expect, it } from 'vitest'
import { leastWidth } from '../notationWidth'

// Round numbers at a scale of 1: beside the staff 35 px left and right, and one px for alphaTab's rounding of the line.
const extras = { sides: 70, scale: 1 }

/**
 * Bars of these widths on one endless line: the first has its clef and time signature in its width
 * already, each other bar is wider by a clef of 50 px where it starts a line.
 */
const bars = (...widths: number[]) => widths.map((width, i) => ({ inLine: width, atLineStart: i === 0 ? width : width + 50 }))

describe('leastWidth', () => {
  it('is what the one bar of a one-bar notation needs', () => {
    expect(leastWidth(bars(300), extras)).toBe(300 + 70 + 1)
  })

  it('is what both bars of a two-bar notation need side by side', () => {
    expect(leastWidth(bars(300, 200), extras)).toBe(300 + 200 + 70 + 1)
  })

  it("is what a bar from the third on needs at a line's start with the bar after it, where that is the most", () => {
    // 100 + 120 for the first line, then 400 + 50 + 380, 380 + 50 + 90 and 90 + 50: the third and fourth bar.
    expect(leastWidth(bars(100, 120, 400, 380, 90), extras)).toBe(400 + 380 + 50 + 70 + 1)
    // 300 + 200 = 500 for the first line, 260 + 50 + 255 = 565 for the third bar and the fourth.
    expect(leastWidth(bars(300, 200, 260, 255), extras)).toBe(565 + 70 + 1)
    // And the first line where it needs more even so: 300 + 260 = 560 against 200 + 50 + 255 = 505.
    expect(leastWidth(bars(300, 260, 200, 255), extras)).toBe(560 + 70 + 1)
  })

  it("does not take the second bar to start a line: the first two bars always share the first line", () => {
    // 100 + 400 = 500 for the first line, 380 + 50 = 430 for the third bar on a line of its own. The second
    // bar at a line's start with the third beside it would need 400 + 50 + 380 = 830, and never stands there.
    expect(leastWidth(bars(100, 400, 380), extras)).toBe(500 + 70 + 1)
    // Nor in a longer notation: 500 for the first line, 380 + 50 + 60 = 490 for the third bar and the fourth.
    expect(leastWidth(bars(100, 400, 380, 60), extras)).toBe(500 + 70 + 1)
  })

  it("counts for each pair what its own first bar is wider by at a line's start", () => {
    // The third bar is wider by 80 px there, the others by 30: 340 + 250 = 590 for it and the fourth.
    // With 30 px for every bar it would be the first line, 300 + 250 = 550.
    const notation = [
      { inLine: 300, atLineStart: 300 },
      { inLine: 250, atLineStart: 280 },
      { inLine: 260, atLineStart: 340 },
      { inLine: 250, atLineStart: 280 },
    ]
    expect(leastWidth(notation, extras)).toBe(590 + 70 + 1)
  })

  it("has room for the last bar alone at a line's start", () => {
    // 100 + 30 = 130 for the first line, 650 for the third bar on a line of its own.
    const notation = [
      { inLine: 100, atLineStart: 100 },
      { inLine: 30, atLineStart: 40 },
      { inLine: 600, atLineStart: 650 },
    ]
    expect(leastWidth(notation, extras)).toBe(650 + 70 + 1)
  })

  it('is a whole number of px, rounded up: a host is as wide as alphaTab reads it', () => {
    expect(leastWidth(bars(300.2), extras)).toBe(372)
    expect(leastWidth(bars(150.25, 150.5), extras)).toBe(372)
  })

  it("leaves one unit of alphaTab's scale for its rounding of the line", () => {
    // Triplet fill at a scale of 1.2, as measured: 333.6 + 380.8 + 70 = 784.4. alphaTab reads a host of
    // 784 px as 653 units, which is less than the 653.67 the two bars need, and breaks between them.
    expect(leastWidth(bars(333.6, 380.8), { sides: 70, scale: 1.2 })).toBe(786)
  })

  it('is nothing for no bars', () => {
    expect(leastWidth([], extras)).toBe(0)
  })
})
