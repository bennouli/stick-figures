import { AlphaTabApi, NotationElement } from '@coderline/alphatab'
import { useEffect, useRef, useState } from 'react'
import type { Exercise } from '../exercise/model'
import { toAlphaTex } from '../exercise/toAlphaTex'
import { alphaTabSettings } from './alphaTabSettings'
import { ScoreFrame } from './ScoreFrame'

interface Props {
  exercise: Exercise
  scale?: number
  /** Called each time the notation has been drawn and has its size, also when drawing it failed. */
  onDrawn?: () => void
}

/** Renders an exercise as drum notation via alphaTab. No playback. */
export default function Score({ exercise, scale = 1.1, onDrawn }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const drawn = useRef(onDrawn)
  useEffect(() => {
    drawn.current = onDrawn
  })
  // Draws on the alphaTab instance, from when it can draw. Nothing is asked of an instance that is destroyed.
  const [draw, setDraw] = useState<((tex: string) => void) | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const settings = alphaTabSettings(scale, [NotationElement.ScoreTitle, NotationElement.EffectDynamics])
    const a = new AlphaTabApi(host.current!, settings)
    let destroyed = false
    a.error.on((e) => setError(String((e as Error)?.message ?? e)))
    a.renderFinished.on(() => setError(null))
    a.postRenderFinished.on(() => drawn.current?.())
    // alphaTab can draw once it has checked its fonts. Asked earlier, it draws at every later font
    // report and never stops listening, which drew every score but the first one twice.
    let stopWaiting: (() => void) | undefined
    const use = () => {
      stopWaiting?.()
      setDraw(() => (tex: string) => {
        if (!destroyed) a.tex(tex)
      })
    }
    if (a.uiFacade.canRender) use()
    else stopWaiting = a.uiFacade.canRenderChanged.on(use)
    return () => {
      stopWaiting?.()
      destroyed = true
      a.destroy()
    }
  }, [scale])

  // Only here is the notation handed over, so it is drawn once: when it changes, and when alphaTab can first draw.
  useEffect(() => {
    try {
      draw?.(toAlphaTex(exercise))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [exercise, draw])

  // A failed drawing is done as well, once its message is shown.
  useEffect(() => {
    if (error) drawn.current?.()
  }, [error])

  return (
    <ScoreFrame>
      {error && <p className="m-2 text-paper-danger">Could not render: {error}</p>}
      <div ref={host} />
    </ScoreFrame>
  )
}
