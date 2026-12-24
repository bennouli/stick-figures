import { useState } from 'react'
import { ClickSwitch } from '@/components/ClickSwitch'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import type { PlaybackState } from '@/playback/playback'
import { PlayButton } from '@/playback/PlayButton'
import { useSpaceBar } from '@/playback/useSpaceBar'

/** A screen with Play and other things to press, without the sound. It counts what the presses do. */
export function SpaceBarPage() {
  const [state, setState] = useState<PlaybackState>('stopped')
  const [counts, setCounts] = useState({ play: 0, stop: 0, next: 0, click: 0, countIn: 0 })
  const count = (what: keyof typeof counts) => setCounts((now) => ({ ...now, [what]: now[what] + 1 }))
  const playback = {
    state,
    play: () => {
      setState('playing')
      count('play')
    },
    stop: () => {
      setState('stopped')
      count('stop')
    },
  }
  useSpaceBar(playback)
  return (
    <>
      <PlayButton playback={playback} />
      <Button onClick={() => count('next')}>Next</Button>
      <ClickSwitch on={counts.click % 2 === 1} onToggle={() => count('click')} />
      <Switch aria-label="Count-in" checked={counts.countIn % 2 === 1} onCheckedChange={() => count('countIn')} />
      <Popover>
        <PopoverTrigger render={<Button variant="secondary" />}>Settings</PopoverTrigger>
        <PopoverContent aria-label="Settings">
          <Switch aria-label="Snare" />
        </PopoverContent>
      </Popover>
      <a href="#exercises">Exercises</a>
      <input aria-label="Title" />
      <output>{JSON.stringify(counts)}</output>
    </>
  )
}
