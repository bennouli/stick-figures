import { useContext, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { PlaybackContext } from '@/playback/usePlayback'
import type { Library } from '../library/library'
import { hear, stopHearing, type Trial } from './hear'

export interface Hearing {
  play: (trial: Trial) => void
  /** The sound that is being loaded to be heard. */
  loading?: Trial
  /** The sounds that were tried and cannot be read, by their ids. */
  unreadable: ReadonlySet<string>
}

/** Lets the user hear the sounds of a library. Playback stops for it: nobody could tell one stroke in the middle of an exercise. */
export function useHearing(library: Library): Hearing {
  const playback = useContext(PlaybackContext)
  const [loading, setLoading] = useState<Trial>()
  const [unreadable, setUnreadable] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => stopHearing, [])

  const play = (trial: Trial) => {
    playback?.stop()
    setLoading(trial)
    const done = () => setLoading((now) => (now === trial ? undefined : now))
    hear(library, trial).then(
      (isHeard) => {
        done()
        if (!isHeard) setUnreadable((before) => new Set([...before, trial.sound]))
      },
      (reason: unknown) => {
        done()
        // Another sound was asked for, or the dialog was closed.
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        console.error(reason)
        toast.error('The sound could not be played. Try again.')
      },
    )
  }
  return { play, loading, unreadable }
}
