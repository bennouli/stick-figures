import { useMemo } from 'react'
import { LazyScore } from '../components/LazyScore'
import type { Exercise } from '../exercise/model'

interface Props {
  exercise: Exercise
  /** The tempo mark: the item tempo, or whatever tempo the exercise is shown at. */
  tempo: number
  scale?: number
  /** Called each time the notation has been drawn and has its size. */
  onDrawn?: () => void
}

/**
 * An exercise's notation with `tempo` as its tempo mark. Every score of the Routines tab is drawn here,
 * on the routine sheet and in the thumbnails alike.
 */
export function ItemScore({ exercise, tempo, scale = 1.2, onDrawn }: Props) {
  // The same object as long as nothing changed, so the score is not drawn again when its surroundings are.
  const shown = useMemo(() => ({ ...exercise, tempo: { ...exercise.tempo, start: tempo } }), [exercise, tempo])
  return <LazyScore exercise={shown} scale={scale} onDrawn={onDrawn} />
}
