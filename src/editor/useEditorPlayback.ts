import { useEffect, useRef } from 'react'
import { clampBpm } from '../audio/metronome'
import { useMetronomeContext } from '../audio/MetronomeContext'
import type { Exercise } from '../exercise/model'
import { usePlayback, type PlaybackControls } from '../playback/usePlayback'

/**
 * Playback of what is on the sheet, saved or not. It starts at the bar of the cursor (rule P1), and every edit
 * stops it (rule P9).
 *
 * It goes at the tempo of the exercise, which is not the one the metronome is set to. So it never joins a click that
 * is on: that starts again with the count-in, at the exercise's tempo, and keeps it after Stop (rules P3 and P4).
 * When the editor is left, the metronome is as the user has set it.
 */
export function useEditorPlayback(exercise: Exercise, cursorBar: number): PlaybackControls {
  const { beatAs, pointAt, release } = useMetronomeContext()
  // What is stored can have any number as its tempo.
  const bpm = clampBpm(exercise.tempo.start)
  const { beats, unit } = exercise.timeSignature
  const playback = usePlayback({ exercise, bpm, startBar: cursorBar, joinsClick: false })

  // While the notation is on the screen, the click has the beats that are written there (rule P7).
  useEffect(() => {
    beatAs({ beats, unit })
    return () => beatAs(undefined)
  }, [beatAs, beats, unit])

  // Not before the first Play: until then a click that is on is the user's own.
  const hasPlayed = useRef(false)
  const isPlaying = playback.state === 'playing'
  useEffect(() => {
    hasPlayed.current ||= isPlaying
    if (hasPlayed.current) pointAt(bpm, { beats, unit })
  }, [pointAt, isPlaying, bpm, beats, unit])
  useEffect(() => release, [release])

  return playback
}
