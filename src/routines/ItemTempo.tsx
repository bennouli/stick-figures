import { MetronomeIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

const SLOWER = [
  { by: -5, text: '−5', label: '5 BPM slower' },
  { by: -1, text: '−1', label: '1 BPM slower' },
]
const FASTER = [
  { by: 1, text: '+1', label: '1 BPM faster' },
  { by: 5, text: '+5', label: '5 BPM faster' },
]

interface Props {
  /** The item tempo in BPM. */
  tempo: number
  /** Asks for another tempo. Keeping it inside the metronome's range is the routine's business. */
  onChange: (tempo: number) => void
}

/** An item tempo as a button that opens the steps to change it: −5, −1, the tempo, +1, +5. */
export function ItemTempo({ tempo, onChange }: Props) {
  const steps = (list: typeof SLOWER) =>
    list.map(({ by, text, label }) => (
      <Button key={by} variant="secondary" aria-label={label} onClick={() => onChange(tempo + by)}>
        {text}
      </Button>
    ))

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="secondary" aria-label={`Tempo ${tempo}, change`} className="shrink-0 tabular-nums" />}>
        {tempo}
        <MetronomeIcon className="opacity-60" />
      </PopoverTrigger>
      <PopoverContent aria-label="Item tempo" align="end" className="w-auto flex-row items-center">
        {steps(SLOWER)}
        <span className="w-12 text-center text-xl font-bold tabular-nums">{tempo}</span>
        {steps(FASTER)}
      </PopoverContent>
    </Popover>
  )
}
