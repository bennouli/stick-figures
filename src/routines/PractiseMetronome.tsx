import { cn } from 'cn'
import { useId } from 'react'
import { ClickSwitch } from '@/components/ClickSwitch'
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
 * The app's metronome as it is placed on the practise screen: its switch, the tempo being practised
 * at with the steps that change it, Keep running, and the beat lights. Where it points and what a move
 * does to it are the practice's business, not this component's.
 *
 * In a row of at least 57rem (the row being the container) it is one line among what else is in the row.
 * In a narrower one it takes the row's whole width, above the rest. There it is still one line from 42rem
 * (@2xl), and below that two: the switch, Keep running and the beat lights, then the tempo with its steps.
 */
export function PractiseMetronome({ tempo, itemTempo, onTempo, keepRunning, onKeepRunning }: Props) {
  const m = useMetronomeContext()
  const keepRunningId = useId()
  return (
    <div role="group" aria-label="Metronome" className="order-first flex basis-full flex-wrap items-center justify-between gap-x-2 gap-y-3 @[57rem]:order-none @[57rem]:basis-auto @[57rem]:justify-start @[57rem]:gap-y-2">
      <ClickSwitch on={m.running} onToggle={m.toggle} />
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
      {/* In the one line there is room for six lights side by side. More of them, as for 12/8, have a second line. */}
      <span className="flex gap-1.5 @[57rem]:max-w-29 @[57rem]:flex-wrap" aria-hidden>
        {m.settings.accents.map((_, i) => (
          <i key={i} className={cn('size-3.5 rounded-full', m.position?.beat === i ? 'bg-brand' : 'bg-surface-raised')} />
        ))}
      </span>
    </div>
  )
}
