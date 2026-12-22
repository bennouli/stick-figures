import { clsx } from 'clsx'
import { useMetronomeContext } from '@/audio/MetronomeContext'
import { Button } from '@/components/ui/button'

/**
 * The app's metronome as it is placed on the practise screen: start and stop, the tempo being practised
 * at, and the beat lights. Where it points is the practice's business, not this component's.
 */
export function PractiseMetronome({ tempo }: { tempo: number }) {
  const m = useMetronomeContext()
  return (
    <div role="group" aria-label="Metronome" className="flex flex-wrap items-center gap-2">
      <Button variant={m.running ? 'destructive' : 'default'} className="min-w-16" onClick={m.toggle}>
        {m.running ? 'Stop' : 'Click'}
      </Button>
      <span className="min-w-20 text-center leading-none">
        <span className="text-4xl font-bold tabular-nums">{tempo}</span>
        <small className="block text-xs text-fg-muted">BPM</small>
      </span>
      <span className="flex gap-1.5" aria-hidden>
        {m.settings.accents.map((_, i) => (
          <i key={i} className={clsx('size-3.5 rounded-full', m.position?.beat === i ? 'bg-brand' : 'bg-surface-raised')} />
        ))}
      </span>
    </div>
  )
}
