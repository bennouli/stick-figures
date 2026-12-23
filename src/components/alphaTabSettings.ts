import { EngravingSettings, FontFileFormat, LogLevel, model, NotationElement, Settings, type SmuflMetadata, StaveProfile } from '@coderline/alphatab'
import { themeColor } from '../styles/themeColor'
import leland from './leland_metadata.json'

// TypeScript reads JSON coordinates as number[], not [number, number].
const { engravingDefaults, glyphBBoxes, glyphsWithAnchors } = leland as unknown as SmuflMetadata

/**
 * Leland's sizes and stem anchors, with Bravura's for the glyphs Leland lacks: the crash, china,
 * half-open hi-hat and diamond noteheads. styles/alphatab.css draws those glyphs from Bravura.
 */
const LELAND: SmuflMetadata = {
  engravingDefaults,
  glyphBBoxes: { ...EngravingSettings.bravuraMetadata.glyphBBoxes, ...glyphBBoxes },
  glyphsWithAnchors: { ...EngravingSettings.bravuraMetadata.glyphsWithAnchors, ...glyphsWithAnchors },
}

/** What a score leaves out: the exercise's title stands beside it, and dynamics are not drawn. */
export const SCORE_HIDDEN = [NotationElement.ScoreTitle, NotationElement.EffectDynamics]

/** Settings for drawing notation without playback, in paper ink, with the given elements hidden. */
export function alphaTabSettings(scale: number, hidden: NotationElement[]): Settings {
  const settings = new Settings()
  settings.core.smuflFontSources = new Map([[FontFileFormat.Woff2, `${import.meta.env.BASE_URL}font/Leland.woff2`]])
  settings.display.resources.engravingSettings.fillFromSmufl(LELAND)
  settings.core.useWorkers = false
  settings.core.enableLazyLoading = false
  settings.core.logLevel = LogLevel.Warning
  settings.player.enablePlayer = false
  settings.display.staveProfile = StaveProfile.Score
  settings.display.scale = scale
  // Notation in paper ink; the feet voice too, not greyed out like a secondary voice.
  const ink = model.Color.fromJson(themeColor('paper-fg'))!
  settings.display.resources.mainGlyphColor = ink
  settings.display.resources.secondaryGlyphColor = ink
  for (const element of hidden) settings.notation.elements.set(element, false)
  return settings
}
