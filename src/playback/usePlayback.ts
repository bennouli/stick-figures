import { createContext, useCallback, useContext, useEffect, useId, useMemo, useSyncExternalStore } from 'react'
import type { Asked, Playback, PlaybackState } from './playback'
import type { Place } from './run'

export const PlaybackContext = createContext<Playback | null>(null)

export interface PlaybackControls {
  state: PlaybackState
  /** Has to be called from a tap, or the browser does not let it sound. */
  play: () => void
  /** Also cancels the loading. */
  stop: () => void
  /**
   * Where in the notation the sound is that is heard at this moment, and null while nothing plays. For whatever
   * draws the playhead: it asks once a frame, and no component is drawn for that.
   */
  position: () => Place | null
}

/**
 * Playback of the exercise that a screen shows. The app plays one at a time. A change of `bpm` is heard at
 * once. It stops when the exercise becomes another one in any way, and when the screen goes away (rule P9). A
 * change of `startBar` holds from the next Play on.
 */
export function usePlayback({ exercise, bpm, startBar, joinsClick }: Asked): PlaybackControls {
  const playback = useContext(PlaybackContext)
  if (!playback) throw new Error('usePlayback outside SoundProvider')
  const owner = useId()
  const state = useSyncExternalStore(playback.subscribe, () => playback.stateOf(owner))

  const stop = useCallback(() => playback.stop(owner), [playback, owner])
  const play = useCallback(() => void playback.play(owner, { exercise, bpm, startBar, joinsClick }), [playback, owner, exercise, bpm, startBar, joinsClick])
  const position = useCallback(() => playback.placeOf(owner), [playback, owner])

  // By its content: a sync that changes nothing of it gives the same exercise as another object.
  const content = useMemo(() => JSON.stringify(exercise), [exercise])
  useEffect(() => stop, [stop, content])
  useEffect(() => playback.setBpm(owner, bpm), [playback, owner, bpm])

  return { state, play, stop, position }
}
