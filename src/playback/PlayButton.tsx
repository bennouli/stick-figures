import { cn } from 'cn'
import { LoaderCircleIcon, PlayIcon, SquareIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { PlaybackControls } from './usePlayback'

const FACES = {
  stopped: { icon: <PlayIcon aria-hidden className="fill-current" />, text: 'Play', look: '' },
  loading: { icon: <LoaderCircleIcon aria-hidden className="animate-spin" />, text: 'Loading', look: 'bg-surface-raised text-fg hover:bg-surface-raised' },
  playing: { icon: <SquareIcon aria-hidden className="fill-current" />, text: 'Stop', look: 'bg-danger text-danger-fg hover:bg-danger' },
}

/**
 * Starts and stops playback. While the sounds are being loaded it says so, and a press cancels that (rule P12).
 * It is as wide in each state, so nothing beside it moves. Its size comes from `className`. With `iconOnly` its
 * text is not seen, for a row of buttons that have none.
 */
export function PlayButton({ playback, iconOnly = false, className }: { playback: Pick<PlaybackControls, 'state' | 'play' | 'stop'>; iconOnly?: boolean; className?: string }) {
  const { state, play, stop } = playback
  const { icon, text, look } = FACES[state]
  return (
    <Button
      aria-label={state === 'loading' ? 'Loading sounds, press to cancel' : undefined}
      title={iconOnly ? text : undefined}
      onClick={state === 'stopped' ? play : stop}
      className={cn(!iconOnly && 'min-w-24', look, className)}
    >
      {icon}
      {iconOnly ? <span className="sr-only">{text}</span> : text}
    </Button>
  )
}
