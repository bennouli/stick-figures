import { AlphaTabApi, LogLevel, model, NotationElement, Settings, StaveProfile } from '@coderline/alphatab'
import { useEffect, useRef, useState } from 'react'
import type { Exercise } from '../exercise/model'
import { toAlphaTex } from '../exercise/toAlphaTex'
import { themeColor } from '../styles/themeColor'
import { ScoreFrame } from './ScoreFrame'

/** Renders an exercise as drum notation via alphaTab. No playback. */
export default function Score({ exercise, scale = 1.1 }: { exercise: Exercise; scale?: number }) {
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<AlphaTabApi | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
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
    settings.notation.elements.set(NotationElement.ScoreTitle, false)
    settings.notation.elements.set(NotationElement.EffectDynamics, false)
    const a = new AlphaTabApi(host.current!, settings)
    a.error.on((e) => setError(String((e as Error)?.message ?? e)))
    a.renderFinished.on(() => setError(null))
    api.current = a
    return () => {
      a.destroy()
      api.current = null
    }
  }, [scale])

  useEffect(() => {
    try {
      api.current?.tex(toAlphaTex(exercise))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [exercise, scale])

  return (
    <ScoreFrame>
      {error && <p className="m-2 text-paper-danger">Could not render: {error}</p>}
      <div ref={host} />
    </ScoreFrame>
  )
}
