import { cn } from 'cn'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import type { FoundItem } from './model'

interface Props {
  /** The items being practised, in the routine's order. */
  items: FoundItem[]
  /** Which of them practice is at. */
  index: number
  /** Moves practice to the item at `index`. */
  onGo: (index: number) => void
}

/**
 * The whole routine while practising, as the rows of the sidebar: "{n}. {exercise name}", without the
 * tempo, which the paper and the metronome show for the item practice is at. A tap on a row moves there.
 * Only the current item is marked: an item's place before or after it says nothing about whether it was
 * practised.
 */
export function PractiseList({ items, index, onGo }: Props) {
  const current = useRef<HTMLLIElement>(null)
  // The current item is in sight when the list is shown and after every move, also in a long routine.
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' })
  }, [index])
  return (
    <ol aria-label="Exercises in this routine" className="flex flex-col gap-2">
      {items.map(({ item, exercise }, i) => (
        <li key={item.id} ref={i === index ? current : undefined}>
          <Button
            variant="secondary"
            aria-current={i === index ? 'step' : undefined}
            // The focus ring is drawn inside the row: the sidebar scrolls, and would cut off one drawn around it.
            className={cn('w-full justify-start ring-inset', i === index && 'border-brand-ring bg-brand-selected font-semibold hover:bg-brand-selected')}
            onClick={() => onGo(i)}
          >
            <span className="min-w-0 truncate">
              {i + 1}. {exercise.title}
            </span>
          </Button>
        </li>
      ))}
    </ol>
  )
}
