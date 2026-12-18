import { clsx } from 'clsx'
import { useMetronomeContext } from '../audio/MetronomeContext'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'

const control = 'h-13 px-3 text-lg font-semibold'
const nudge = clsx(control, 'min-w-13')

/** Compact metronome controls for views that show notation. */
export function MetronomeBar() {
  const m = useMetronomeContext()
  const { bpm, accents } = m.settings
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant={m.running ? 'danger-solid' : 'primary'} className={clsx(control, 'min-w-24')} onClick={m.toggle}>
        {m.running ? 'Stop' : 'Click'}
      </Button>
      <IconButton label="5 BPM slower" className={nudge} onClick={() => m.nudgeBpm(-5)}>
        −5
      </IconButton>
      <IconButton label="1 BPM slower" className={nudge} onClick={() => m.nudgeBpm(-1)}>
        −
      </IconButton>
      <span className="min-w-18 text-center text-3xl font-bold tabular-nums">
        {bpm}
        <small className="text-xs text-fg-muted"> BPM</small>
      </span>
      <IconButton label="1 BPM faster" className={nudge} onClick={() => m.nudgeBpm(1)}>
        +
      </IconButton>
      <IconButton label="5 BPM faster" className={nudge} onClick={() => m.nudgeBpm(5)}>
        +5
      </IconButton>
      <span className="ml-2 flex gap-1.5" aria-hidden>
        {accents.map((_, i) => (
          <i key={i} className={clsx('size-3.5 rounded-full', m.position?.beat === i ? 'bg-accent' : 'bg-surface-raised')} />
        ))}
      </span>
    </div>
  )
}
