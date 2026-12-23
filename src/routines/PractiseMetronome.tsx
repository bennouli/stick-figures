import { cn } from 'cn'
import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useMetronomeContext } from '../audio/MetronomeContext'
import { TempoSteps } from './TempoSteps'

interface Props {
  /** The tempo being practised at, in BPM. */
  tempo: number
  /** The item tempo, which the routine has for what is being practised. */
  itemTempo: number
  /** Asks for another tempo to practise at. */
  onTempo: (tempo: number) => void
  /** Whether a running click carries on when practice moves to another item. */
  keepRunning: boolean
  onKeepRunning: (keepRunning: boolean) => void
}

/**
 * The app's metronome as it is placed on the practise screen: start and stop, the tempo being practised
 * at with the steps that change it, Keep running, and the beat lights. Where it points and what a move
 * does to it are the practice's business, not this component's.
 *
 * In a row of at least 48rem (@3xl, the row being the container) it is one line among what else is in
 * the row. In a narrower one it takes the row's whole width, above the rest. There it is still one line
 * from 42rem (@2xl), and below that two: start and stop, Keep running and the beat lights, then the
 * tempo with its steps.
 */
export function PractiseMetronome({ tempo, itemTempo, onTempo, keepRunning, onKeepRunning }: Props) {
  const m = useMetronomeContext()
  const keepRunningId = useId()
  return (
    <div role="group" aria-label="Metronome" className="order-first flex basis-full flex-wrap items-center justify-between gap-x-2 gap-y-3 @3xl:order-none @3xl:basis-auto @3xl:justify-start @3xl:gap-y-2">
      <Button variant={m.running ? 'destructive' : 'default'} className="min-w-16" onClick={m.toggle}>
        {m.running ? 'Stop' : 'Click'}
      </Button>
      <div className="flex items-center gap-2 px-2">
        <Switch id={keepRunningId} checked={keepRunning} onCheckedChange={onKeepRunning} />
        <Label htmlFor={keepRunningId}>Keep running</Label>
      </div>
      <div className="order-last flex basis-full items-center justify-center gap-2 @2xl:order-none @2xl:basis-auto">
        <TempoSteps tempo={tempo} onChange={onTempo}>
          {/* An output, so that a step's result is also said to someone who does not see it. */}
          <output className="min-w-20 text-center leading-none">
            <span className="text-4xl font-bold tabular-nums">{tempo}</span>
            <small className="block text-xs text-fg-muted">{tempo === itemTempo ? 'BPM' : `routine: ${itemTempo}`}</small>
          </output>
        </TempoSteps>
      </div>
      <span className="flex gap-1.5" aria-hidden>
        {m.settings.accents.map((_, i) => (
          <i key={i} className={cn('size-3.5 rounded-full', m.position?.beat === i ? 'bg-brand' : 'bg-surface-raised')} />
        ))}
      </span>
    </div>
  )
}
