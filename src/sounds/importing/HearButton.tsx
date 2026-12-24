import { LoaderCircleIcon, Volume2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Trial } from './hear'
import type { Hearing } from './useHearing'

/** Plays one stroke of a sound. Without a sound there is nothing to press. */
export function HearButton({ label, trial, hearing }: { label: string; trial: Trial | undefined; hearing: Hearing }) {
  const { loading, play } = hearing
  const isLoading = loading !== undefined && loading.sound === trial?.sound && loading.drum === trial.drum
  return (
    <Button variant="ghost" size="icon" aria-label={`Hear ${label}`} title={`Hear ${label}`} className="size-11" disabled={!trial} onClick={() => trial && play(trial)}>
      {isLoading ? <LoaderCircleIcon aria-hidden className="size-5 animate-spin" /> : <Volume2Icon aria-hidden className="size-5" />}
    </Button>
  )
}
