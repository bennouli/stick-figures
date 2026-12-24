import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react'
import { MetronomeProvider, useMetronomeContext } from '../audio/MetronomeContext'
import { onInterrupted } from '../audio/output'
import { useKeepAwake } from '../audio/wakeLock'
import { Playback } from './playback'
import { usePlaybackSettings } from './settings'
import { PlaybackContext } from './usePlayback'

/** All that sounds in the app: one metronome and one playback, which goes on while the views change. */
export function SoundProvider({ children }: { children: ReactNode }) {
  return (
    <MetronomeProvider>
      <PlaybackProvider>{children}</PlaybackProvider>
    </MetronomeProvider>
  )
}

/** Playback makes the metronome's clicks while it plays, so it needs the metronome around it. */
function PlaybackProvider({ children }: { children: ReactNode }) {
  const { lendClick, settings: click, running } = useMetronomeContext()
  const settings = usePlaybackSettings()
  const [playback] = useState(() => new Playback(lendClick))

  useEffect(() => playback.setSettings(settings), [playback, settings])
  useEffect(() => playback.setClick(click, running), [playback, click, running])
  useEffect(() => onInterrupted(() => playback.interrupt()), [playback])
  useEffect(() => () => playback.stop(), [playback])
  useKeepAwake(useSyncExternalStore(playback.subscribe, () => playback.isPlaying))

  return <PlaybackContext.Provider value={playback}>{children}</PlaybackContext.Provider>
}
