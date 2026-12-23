import { cn } from 'cn'
import { CloudOffIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'

/** What the mark is called: read by a screen reader, and shown when the pointer rests on it (rule W3, in the words of rule P9). */
export const SWAP_MARK_NAME = 'Unsent version on this device'

/**
 * The mark of a swap (rule W3). It stands on the entry of an exercise in the Exercises list and on the
 * tile of a routine in the Routines catalog, and says that the entry has a version on this device that
 * was never sent. It takes the colour of the text around it, so it shows on a selected entry too.
 */
export function SwapMark({ className }: { className?: string }) {
  return (
    <Badge role="img" aria-label={SWAP_MARK_NAME} title={SWAP_MARK_NAME} variant="outline" className={cn('border-current px-1.5 text-current', className)}>
      <CloudOffIcon aria-hidden />
    </Badge>
  )
}
