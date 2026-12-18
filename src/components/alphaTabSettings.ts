import { LogLevel, model, NotationElement, Settings, StaveProfile } from '@coderline/alphatab'
import { themeColor } from '../styles/themeColor'

/** Settings for drawing notation without playback, in paper ink, with the given elements hidden. */
export function alphaTabSettings(scale: number, hidden: NotationElement[]): Settings {
  const settings = new Settings()
  settings.core.fontDirectory = `${import.meta.env.BASE_URL}font/`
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
