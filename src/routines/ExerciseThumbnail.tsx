import { useEffect, useRef, useState } from 'react'
import type { Exercise } from '../exercise/model'
import { ItemScore } from './ItemScore'
import { ScaledPaper } from './ScaledPaper'

/** The width the notation is drawn at before it is shrunk. */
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
 * short exercise stays small and a long one is not cut. What it shows is named beside it.
 *
 * It is a picture to know the exercise by, not paper to play from: the notation is drawn in a fixed
 * width and breaks its lines there, so that it stays as large as the tile allows. The rule of the papers,
 * that notation takes the width it needs, would shrink a wide exercise until nothing could be made out.
 *
 * The notation is laid out at once, which gives the thumbnail its height, and painted only once it is in
 * view: the exercise picker shows every exercise there is, and painting them all held up its opening.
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

  const height = Math.min(width * HEIGHT.max, Math.max(width * HEIGHT.min, drawnHeight * (width / DRAWN_WIDTH)))
  return (
    <ScaledPaper width={width} height={height} drawnWidth={DRAWN_WIDTH} drawnRef={drawn}>
      <ItemScore exercise={exercise} tempo={tempo} scale={SCALE} leastWidth={null} paintInView />
    </ScaledPaper>
  )
}
