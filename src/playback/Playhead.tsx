import type { AlphaTabApi } from '@coderline/alphatab'
import { useEffect, useRef } from 'react'
import { type DrawnNotation, drawnNotation, placeIn } from './drawnNotation'
import { Following } from './following'
import type { PlaybackControls } from './usePlayback'

interface Props {
  /** What has drawn the notation. */
  score: Pick<AlphaTabApi, 'renderer' | 'postRenderFinished'>
  position: PlaybackControls['position']
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

/** In px of the notation. Wide enough to be seen on paper that is scaled to a third. */
const LINE_WIDTH = 3

/**
 * The playhead: a line that moves through the notation with the sound, and a tint on the bar that plays (rule H1).
 * The page follows it (rule H5).
 *
 * It belongs into the same `relative` box as the element alphaTab draws in, before it, so that the ink stays on
 * top. Scaled paper scales it, too. It is there only while something plays: each Play starts following anew.
 *
 * It moves by itself once a frame, without React (rule H6), and reads where the bars and beats are only after a drawing.
 */
export function Playhead({ score, position }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const tint = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLDivElement>(null)
  const following = useRef<Following>(null)

  useEffect(() => {
    const follower = new Following(box.current!, () => !matchMedia(REDUCED_MOTION).matches)
    following.current = follower
    return () => follower.stop()
  }, [])

  useEffect(() => {
    const reduced = matchMedia(REDUCED_MOTION)
    let notation: DrawnNotation | null = null
    const collect = () => {
      const { boundsLookup } = score.renderer
      notation = boundsLookup && drawnNotation(boundsLookup)
      following.current?.redrawn()
    }
    collect()
    const stopCollecting = score.postRenderFinished.on(collect)

    let frame = 0
    const move = () => {
      frame = requestAnimationFrame(move)
      const place = position()
      const at = place && notation && placeIn(notation, place, reduced.matches)
      box.current!.hidden = !at
      if (!at) return
      const { bar, x } = at
      const height = bar.staff.to - bar.staff.from
      put(tint.current!, bar.x, bar.staff.from, bar.w, height)
      put(line.current!, x - LINE_WIDTH / 2, bar.staff.from, LINE_WIDTH, height)
      following.current?.show(at.playing, at.after, x)
    }
    move()
    return () => {
      cancelAnimationFrame(frame)
      stopCollecting()
    }
  }, [score, position])

  return (
    <div ref={box} aria-hidden data-testid="playhead" className="pointer-events-none absolute inset-0" hidden>
      <div ref={tint} className="absolute top-0 left-0 rounded-sm bg-paper-playhead-soft" />
      <div ref={line} className="absolute top-0 left-0 rounded-full bg-paper-playhead will-change-transform" />
    </div>
  )
}

/** By a transform, which the browser moves without laying out or painting anything again. What stays the same costs nothing. */
function put({ style }: HTMLElement, x: number, y: number, width: number, height: number) {
  style.transform = `translate(${x}px, ${y}px)`
  style.width = `${width}px`
  style.height = `${height}px`
}
