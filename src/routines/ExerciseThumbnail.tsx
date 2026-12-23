import { useEffect, useRef, useState } from 'react'
import { useLeastWidth } from '../components/leastWidths'
import { SCORE_FRAME_SIDES } from '../components/ScoreFrame'
import type { Exercise } from '../exercise/model'
import { ItemScore } from './ItemScore'
import { ScaledPaper } from './ScaledPaper'

/** The width the notation is drawn at before it is shrunk, where it needs no more. */
const DRAWN_WIDTH = 460
/** The scale it is drawn at. */
const SCALE = 0.9
/** The least and the most a thumbnail's height may be, for a width of one. */
const HEIGHT = { min: 0.3, max: 1.3 }

interface Props {
  exercise: Exercise
  width: number
  /** The tempo mark. Default: the exercise's start tempo. */
  tempo?: number
}

/**
 * One exercise's notation as a picture on paper. It is as tall as its notation, within limits, so a
 * short exercise stays small and a long one is not cut. Notation that needs more than the drawn width
 * is drawn as wide as it needs, and so comes out smaller. What it shows is named beside it.
 */
export function ExerciseThumbnail({ exercise, width, tempo = exercise.tempo.start }: Props) {
  const drawn = useRef<HTMLDivElement>(null)
  // Known only once the notation is drawn: until then the thumbnail has its least height.
  const [drawnHeight, setDrawnHeight] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setDrawnHeight(entry.contentRect.height))
    observer.observe(drawn.current!)
    return () => observer.disconnect()
  }, [])

  const leastWidth = useLeastWidth([exercise], SCALE)
  const drawnWidth = Math.max(DRAWN_WIDTH, (leastWidth ?? 0) + SCORE_FRAME_SIDES)
  const height = Math.min(width * HEIGHT.max, Math.max(width * HEIGHT.min, drawnHeight * (width / drawnWidth)))
  return (
    <ScaledPaper width={width} height={height} drawnWidth={drawnWidth} drawnRef={drawn}>
      <ItemScore exercise={exercise} tempo={tempo} scale={SCALE} leastWidth={leastWidth} />
    </ScaledPaper>
  )
}
