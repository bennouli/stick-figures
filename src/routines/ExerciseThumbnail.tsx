import { useLayoutEffect, useRef } from 'react'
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
 *
 * The height is written to the paper itself, the moment the browser reports the notation's. A state
 * would be drawn a moment later, and WebKit paints in between: a thumbnail was seen with its notation at
 * its least height, and then grew and moved the ones below it.
 */
export function ExerciseThumbnail({ exercise, width, tempo = exercise.tempo.start }: Props) {
  const paper = useRef<HTMLDivElement>(null)
  const drawn = useRef<HTMLDivElement>(null)
  // Known only once the notation is drawn: until then the thumbnail has its least height.
  const drawnHeight = useRef(0)
  useLayoutEffect(() => {
    const fit = () => {
      const height = Math.min(width * HEIGHT.max, Math.max(width * HEIGHT.min, drawnHeight.current * (width / DRAWN_WIDTH)))
      paper.current!.style.height = `${height}px`
    }
    // Before the first paint, and from the height last reported: nothing is read here, since reading a
    // size between two writes makes the browser lay the whole list out anew for every thumbnail in it.
    fit()
    const observer = new ResizeObserver(([entry]) => {
      drawnHeight.current = entry.contentRect.height
      fit()
    })
    observer.observe(drawn.current!)
    return () => observer.disconnect()
  }, [width])

  return (
    <ScaledPaper ref={paper} width={width} drawnWidth={DRAWN_WIDTH} drawnRef={drawn}>
      <ItemScore exercise={exercise} tempo={tempo} scale={SCALE} leastWidth={null} paintInView />
    </ScaledPaper>
  )
}
