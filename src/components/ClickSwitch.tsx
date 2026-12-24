import { cn } from 'cn'
import { Toggle } from '@/components/ui/toggle'

interface Props {
  on: boolean
  onToggle: () => void
  className?: string
}

/**
 * Switches the click on and off, on every screen with notation. It is called "Click" in both states, so that only
 * Play changes its name (rule P14): the lamp and the frame show that it is on. Its size comes from `className`.
 */
export function ClickSwitch({ on, onToggle, className }: Props) {
  return (
    <Toggle
      pressed={on}
      onPressedChange={onToggle}
      className={cn('cursor-pointer gap-2 bg-surface-raised inset-ring-2 inset-ring-transparent hover:bg-surface-raised aria-pressed:bg-brand-selected aria-pressed:inset-ring-brand', className)}
    >
      <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full border-2', on ? 'border-fg bg-fg' : 'border-fg-muted')} />
      Click
    </Toggle>
  )
}
