import { describe, expect, it } from 'vitest'
import { FULL_SCALE, FULL_SCALE_WIDTH, notationScale } from '../notationScale'

describe('the scale of the notation while practising', () => {
  it('is the full scale where the paper is wide enough', () => {
    expect(notationScale(FULL_SCALE_WIDTH)).toBe(FULL_SCALE)
    expect(notationScale(2000)).toBe(FULL_SCALE)
  })

  it('is smaller in proportion on a narrower paper, so a bar is not pressed together', () => {
    // A phone: 390 px wide, less the page's and the paper's paddings.
    expect(notationScale(302)).toBe(0.75)
    expect(notationScale(400)).toBe(1)
  })

  it('changes in steps, not with every px', () => {
    expect(notationScale(400)).toBe(notationScale(415))
    expect(notationScale(420)).toBe(1.05)
  })

  it('never goes below what can still be read', () => {
    expect(notationScale(100)).toBe(0.6)
  })

  it('is the full scale as long as the paper is not measured', () => {
    expect(notationScale(0)).toBe(FULL_SCALE)
  })
})
