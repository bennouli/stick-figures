import { useMemo, useState } from 'react'
import { LazyScore } from '../components/LazyScore'
import { ScoreLoading } from '../components/ScoreFrame'
import type { Exercise } from '../exercise/model'
import type { PlaybackControls } from '../playback/usePlayback'

interface Props {
  exercise: Exercise
  /** The tempo mark: the item tempo, or whatever tempo the exercise is shown at. A change while it plays is drawn after that. */
  tempo: number
  scale: number
  /**
   * The least width of the notation on this paper, from `useLeastWidth` at the same scale: the widest of
   * all the notations that share the paper's width. While it is `undefined`, not known yet, a score that
   * was not drawn before is not drawn, and one that was stays as it is.
   */
  leastWidth: number | null | undefined
  /** Called each time the notation has been drawn and has its size. */
  onDrawn?: () => void
  /** The score's `paintInView`: its lines are painted only once they are in view. */
  paintInView?: boolean
  /** Playback of this exercise: the score shows its playhead. */
  playback?: Pick<PlaybackControls, 'state' | 'position'>
}

/**
 * An exercise's notation with `tempo` as its tempo mark. Every score of the Routines tab is drawn here.
 * On a paper, which is the routine sheet, its thumbnail and the page shown while practising, notation
 * takes the width it needs: no bar is pressed together and no line but the last has one bar, and the
 * paper is as wide as that needs. The small picture of one exercise (`ExerciseThumbnail`) is the
 * exception: it passes `null` and its notation takes the room it is given.
 */
export function ItemScore({ exercise, tempo, scale, leastWidth, onDrawn, paintInView, playback }: Props) {
  // While it plays, the tempo mark stays as it is drawn, and the controls show the tempo that is tried: drawing a long
  // exercise again can keep the page busy for longer than sound is handed out ahead.
  const [mark, setMark] = useState(tempo)
  if (mark !== tempo && playback?.state !== 'playing') setMark(tempo)
  // The same object as long as nothing changed, so the score is not drawn again when its surroundings are.
  const shown = useMemo(() => ({ ...exercise, tempo: { ...exercise.tempo, start: mark } }), [exercise, mark])
  // The least width this exercise was last drawn with: it holds while another notation on the paper is measured.
  const [last, setLast] = useState({ exercise, leastWidth })
  if (leastWidth !== undefined && (last.exercise !== exercise || last.leastWidth !== leastWidth)) setLast({ exercise, leastWidth })
  const width = leastWidth === undefined && last.exercise === exercise ? last.leastWidth : leastWidth
  if (width === undefined) return <ScoreLoading />
  return <LazyScore exercise={shown} scale={scale} leastWidth={width} onDrawn={onDrawn} paintInView={paintInView} playback={playback} />
}
