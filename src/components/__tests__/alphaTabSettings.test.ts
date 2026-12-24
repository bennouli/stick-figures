import { describe, expect, it, vi } from 'vitest'
import { EngravingSettings } from '@coderline/alphatab'
import { alphaTabSettings } from '../alphaTabSettings'

// themeColor needs a canvas, which jsdom lacks; these tests don't look at the ink.
vi.mock('../../styles/themeColor', () => ({ themeColor: () => null }))

it("leaves alphaTab's own player off: the sound is the app's (rule H2)", () => {
  expect(alphaTabSettings(1, []).player.enablePlayer).toBe(false)
})

describe('music font', () => {
  const engraving = () => alphaTabSettings(1, []).display.resources.engravingSettings

  it('draws with Leland, spaced by its own metadata', () => {
    const settings = alphaTabSettings(1, [])
    expect([...settings.core.smuflFontSources!.values()]).toEqual(['/font/Leland.woff2'])
    expect(engraving().stemThickness).not.toBe(EngravingSettings.bravuraDefaults.stemThickness)
  })

  it.each([
    ['half-open hi-hat', 0xe0f7],
    ['crash', 0xe0f8],
    ['china', 0xe0f9],
    ['rimshot and ride bell', 0xe0dd],
  ])('gives the %s notehead, missing from Leland, its Bravura size', (_, symbol) => {
    const width = engraving().glyphWidths.get(symbol)
    expect(width).toBeGreaterThan(0)
    expect(width).toBe(EngravingSettings.bravuraDefaults.glyphWidths.get(symbol))
  })
})
