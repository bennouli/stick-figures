import { AlphaTabApi, NotationElement } from '@coderline/alphatab'
import { useEffect, useRef, useState } from 'react'
import type { Exercise } from '../exercise/model'
import { toAlphaTex } from '../exercise/toAlphaTex'
import { alphaTabSettings } from './alphaTabSettings'
import { ScoreFrame } from './ScoreFrame'

/** Renders an exercise as drum notation via alphaTab. No playback. */
export default function Score({ exercise, scale = 1.1 }: { exercise: Exercise; scale?: number }) {
  const host = useRef<HTMLDivElement>(null)
  // The alphaTab instance, from when it can draw.
  const api = useRef<AlphaTabApi | null>(null)
  const [ready, setReady] = useState<AlphaTabApi | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const settings = alphaTabSettings(scale, [NotationElement.ScoreTitle, NotationElement.EffectDynamics])
    const a = new AlphaTabApi(host.current!, settings)
    a.error.on((e) => setError(String((e as Error)?.message ?? e)))
    a.renderFinished.on(() => setError(null))
    // alphaTab can draw once it has checked its fonts. Asked earlier, it draws at every later font
    // report and never stops listening, which drew every score but the first one twice.
    let stopWaiting: (() => void) | undefined
    const use = () => {
      stopWaiting?.()
      api.current = a
      setReady(a)
    }
    if (a.uiFacade.canRender) use()
    else stopWaiting = a.uiFacade.canRenderChanged.on(use)
    return () => {
      stopWaiting?.()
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
  }, [exercise, ready])

  return (
    <ScoreFrame>
      {error && <p className="m-2 text-paper-danger">Could not render: {error}</p>}
      <div ref={host} />
    </ScoreFrame>
  )
}
