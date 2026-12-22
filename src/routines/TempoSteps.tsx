import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'

const SLOWER = [
  { by: -5, text: '−5', label: '5 BPM slower' },
  { by: -1, text: '−1', label: '1 BPM slower' },
]
const FASTER = [
  { by: 1, text: '+1', label: '1 BPM faster' },
  { by: 5, text: '+5', label: '5 BPM faster' },
]

interface Props {
  /** The tempo the steps start from, in BPM. */
  tempo: number
  /** Asks for another tempo. Keeping it inside the metronome's range is the caller's business. */
  onChange: (tempo: number) => void
  /** The tempo as it is shown, between the slower steps and the faster ones. */
  children: ReactNode
}

/** The steps that change a tempo, around the tempo itself: −5, −1, the tempo, +1, +5. */
export function TempoSteps({ tempo, onChange, children }: Props) {
  const steps = (list: typeof SLOWER) =>
    list.map(({ by, text, label }) => (
      <Button key={by} variant="secondary" aria-label={label} onClick={() => onChange(tempo + by)}>
        {text}
      </Button>
    ))
  return (
    <>
      {steps(SLOWER)}
      {children}
      {steps(FASTER)}
    </>
  )
}
