import { describe, expect, it } from 'vitest'
import { leastWidth } from '../notationWidth'

// Round numbers at a scale of 1: beside the staff 35 px left and right, a clef of 50 px at a line's start,
// and one px for alphaTab's rounding of the line.
const extras = { lineStart: 50, sides: 70, scale: 1 }

describe('leastWidth', () => {
  it('is what the one bar of a one-bar notation needs', () => {
    expect(leastWidth([300], extras)).toBe(300 + 70 + 1)
  })

  it('is what both bars of a two-bar notation need side by side', () => {
    // The first bar's natural width has its clef and time signature in it already.
    expect(leastWidth([300, 200], extras)).toBe(300 + 200 + 70 + 1)
  })

  it('is what the widest two neighbouring bars need, wherever they are', () => {
    // 100 + 120, 120 + 400, 400 + 380, 380 + 90: the third and fourth bar.
    expect(leastWidth([100, 120, 400, 380, 90], extras)).toBe(400 + 380 + 50 + 70 + 1)
  })

  it('counts the clef for every pair but the first: that pair may start a line', () => {
    // 300 + 200 = 500 for the first pair, 200 + 260 + 50 = 510 for the second.
    expect(leastWidth([300, 200, 260], extras)).toBe(510 + 70 + 1)
    // And the first pair where it is the wider one even so: 300 + 260 = 560 against 260 + 200 + 50 = 510.
    expect(leastWidth([300, 260, 200], extras)).toBe(560 + 70 + 1)
  })

  it('is a whole number of px, rounded up: a host is as wide as alphaTab reads it', () => {
    expect(leastWidth([300.2], extras)).toBe(372)
    expect(leastWidth([150.25, 150.5], extras)).toBe(372)
  })

  it("leaves one unit of alphaTab's scale for its rounding of the line", () => {
    // Triplet fill at a scale of 1.2, as measured: 333.6 + 380.8 + 70 = 784.4. alphaTab reads a host of
    // 784 px as 653 units, which is less than the 653.67 the two bars need, and breaks between them.
    expect(leastWidth([333.6, 380.8], { lineStart: 40.8, sides: 70, scale: 1.2 })).toBe(786)
  })

  it('is nothing for no bars', () => {
    expect(leastWidth([], extras)).toBe(0)
  })
})
