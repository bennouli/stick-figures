import { MetronomeIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { TempoSteps } from './TempoSteps'

interface Props {
  /** The item tempo in BPM. */
  tempo: number
  /** Asks for another tempo. Keeping it inside the metronome's range is the routine's business. */
  onChange: (tempo: number) => void
}

/** An item tempo as a button that opens the steps to change it: −5, −1, the tempo, +1, +5. */
export function ItemTempo({ tempo, onChange }: Props) {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="secondary" aria-label={`Tempo ${tempo}, change`} className="shrink-0 tabular-nums" />}>
        {tempo}
        <MetronomeIcon className="opacity-60" />
      </PopoverTrigger>
      <PopoverContent aria-label="Item tempo" align="end" className="w-auto flex-row items-center">
        <TempoSteps tempo={tempo} onChange={onChange}>
          <span className="w-12 text-center text-xl font-bold tabular-nums">{tempo}</span>
        </TempoSteps>
      </PopoverContent>
    </Popover>
  )
}
