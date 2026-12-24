import { AlphaTabApi } from '@coderline/alphatab'
import { useEffect, useRef, useState } from 'react'
import type { Exercise } from '../exercise/model'
import { toAlphaTex } from '../exercise/toAlphaTex'
import { Playhead } from '../playback/Playhead'
import type { PlaybackControls } from '../playback/usePlayback'
import { alphaTabSettings, SCORE_HIDDEN } from './alphaTabSettings'
import { ScoreFrame } from './ScoreFrame'

interface Props {
  exercise: Exercise
  scale?: number
  /**
   * The least width of the notation, in px: see `useLeastWidth`. With it the notation is never narrower,
   * however little room it is given, and then reaches out of its card. It must be known when the score
   * is first shown: alphaTab lays the notation out again whenever its width changes.
   * Without it the notation takes the room it is given, and alphaTab presses its bars together where
   * that is too little.
   */
  leastWidth?: number | null
  /**
   * Called each time the notation has been drawn and has its size, also when drawing it failed. With
   * `paintInView` that is once it is laid out, before any of it is painted.
   */
  onDrawn?: () => void
  /**
   * Has alphaTab paint only the lines of the notation that are in view, each when it comes into view.
   * All of it is laid out at once even so: the score has its size from the start, and nothing moves when
   * a line is painted. For a list of many small scores, most of them out of view.
   */
  paintInView?: boolean
  /** Playback of this very exercise: while it plays, the playhead moves through the notation and the page follows it. */
  playback?: Pick<PlaybackControls, 'state' | 'position'>
}

/** Renders an exercise as drum notation via alphaTab, which only draws: the sound is the app's own (rule H2). */
export default function Score({ exercise, scale = 1.1, leastWidth, onDrawn, paintInView = false, playback }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const drawn = useRef(onDrawn)
  useEffect(() => {
    drawn.current = onDrawn
  })
  // The alphaTab instance, from when it can draw. Nothing is asked of an instance that is destroyed.
  const [ready, setReady] = useState<{ api: AlphaTabApi; draw: (tex: string) => void } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const settings = alphaTabSettings(scale, SCORE_HIDDEN)
    settings.core.enableLazyLoading = paintInView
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
      setReady({
        api: a,
        draw: (tex) => {
          if (!destroyed) a.tex(tex)
        },
      })
    }
    if (a.uiFacade.canRender) use()
    else stopWaiting = a.uiFacade.canRenderChanged.on(use)
    return () => {
      stopWaiting?.()
      destroyed = true
      a.destroy()
    }
  }, [scale, paintInView])

  // Only here is the notation handed over, so it is drawn once: when it changes, and when alphaTab can first draw.
  useEffect(() => {
    try {
      ready?.draw(toAlphaTex(exercise))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [exercise, ready])

  // A failed drawing is done as well, once its message is shown.
  useEffect(() => {
    if (error) drawn.current?.()
  }, [error])

  return (
    <ScoreFrame spills={leastWidth != null}>
      {error && <p className="m-2 text-paper-danger">Could not render: {error}</p>}
      <div className="relative">
        {ready && playback?.state === 'playing' && <Playhead score={ready.api} position={playback.position} />}
        <div ref={host} style={leastWidth == null ? undefined : { minWidth: leastWidth }} />
      </div>
    </ScoreFrame>
  )
}
