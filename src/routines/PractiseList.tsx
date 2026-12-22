import { cn } from 'cn'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import type { FoundItem, RoutineItem } from './model'

interface Props {
  /** The items being practised, in the routine's order. */
  items: FoundItem[]
  /** Which of them practice is at. */
  index: number
  /** The tempo an item is practised at: its item tempo, or the one tried for it in this practice. */
  tempoOf: (item: RoutineItem) => number
  /** Moves practice to the item at `index`. */
  onGo: (index: number) => void
}

/**
 * The whole routine while practising, as the rows of the sidebar: "{n}. {exercise name}" and the tempo
 * each item is practised at. A tap on a row moves there. Only the current item is marked: an item's place
 * before or after it says nothing about whether it was practised.
 */
export function PractiseList({ items, index, tempoOf, onGo }: Props) {
  const current = useRef<HTMLLIElement>(null)
  // The current item is in sight when the list is shown and after every move, also in a long routine.
  useEffect(() => {
    current.current?.scrollIntoView?.({ block: 'nearest' })
  }, [index])
  return (
    <ol aria-label="Exercises in this routine" className="flex flex-col gap-2">
      {items.map(({ item, exercise }, i) => (
        <li key={item.id} ref={i === index ? current : undefined}>
          <Button
            variant="secondary"
            aria-current={i === index ? 'step' : undefined}
            // The focus ring is drawn inside the row: the sidebar scrolls, and would cut off one drawn around it.
            className={cn('w-full justify-between gap-3 ring-inset', i === index && 'border-brand-ring bg-brand-selected font-semibold hover:bg-brand-selected')}
            onClick={() => onGo(i)}
          >
            <span className="min-w-0 truncate">
              {i + 1}. {exercise.title}
            </span>{' '}
            <span className="tabular-nums">
              {tempoOf(item)}
              <span className="sr-only"> BPM</span>
            </span>
          </Button>
        </li>
      ))}
    </ol>
  )
}
