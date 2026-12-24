import { clsx } from 'clsx'
import type { ReactNode } from 'react'
import { useMetronomeContext } from '../audio/MetronomeContext'
import { IconButton } from '../ui/IconButton'
import { ClickSwitch } from './ClickSwitch'

const control = 'h-13 text-lg font-semibold'
const nudge = clsx(control, 'min-w-11 px-2 sm:min-w-13 sm:px-3')

/** Compact metronome controls for views that show notation. `children` come first in the row. */
export function MetronomeBar({ className, children }: { className?: string; children?: ReactNode }) {
  const m = useMetronomeContext()
  const { bpm, accents } = m.settings
  return (
    <div className={clsx('flex flex-wrap items-center gap-2', className)}>
      {children}
      <ClickSwitch on={m.running} onToggle={m.toggle} className={clsx(control, 'rounded-xl bg-surface px-3')} />
      {/* On a phone the tempo has a row of its own, below the lights. Those are beside Click where there is room, else under it. */}
      <div className="order-last flex items-center gap-1.5 sm:order-none sm:gap-2">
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
      </div>
      <span className="flex gap-1 sm:ml-2 sm:gap-1.5" aria-hidden>
        {accents.map((_, i) => (
          <i key={i} className={clsx('size-2.5 rounded-full sm:size-3.5', m.position?.beat === i ? 'bg-brand' : 'bg-surface-raised')} />
        ))}
      </span>
    </div>
  )
}
