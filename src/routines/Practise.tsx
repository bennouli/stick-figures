import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { ItemScore } from './ItemScore'
import { type FindExercise, type FoundItem, foundItems, keepsRunning, type Routine, routineName } from './model'
import { PractiseMetronome } from './PractiseMetronome'
import { usePractice } from './usePractice'
import { useStaffInset } from './useStaffInset'

interface Props {
  routine: Routine
  find: FindExercise
  /** Practice is over: by Stop practising, or by Finish on the last item. */
  onLeave: () => void
  /** Keep running was toggled. It is the routine's, and is stored at once. */
  onKeepRunning: (keepRunning: boolean) => void
}

/**
 * Practising a routine: one exercise at a time on paper, moved through by hand. It takes the whole
 * screen: a top bar, the paper, and one row with Previous, the metronome and Next.
 */
export function Practise({ routine, find, onLeave, onKeepRunning }: Props) {
  const practice = usePractice(foundItems(routine, find), keepsRunning(routine))
  const { index, item, exercise } = practice
  return (
    <div className="flex h-full flex-col gap-4 page-pad page-pt">
      <header className="flex shrink-0 flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={onLeave}>
          <X aria-hidden />
          Stop practising
        </Button>
        <h1 className="min-w-0 flex-1 truncate px-2 text-xl font-bold">
          {routineName(routine)}
          <span className="ml-3 font-normal text-fg-muted">
            {index + 1} of {practice.count}
          </span>
        </h1>
      </header>
      {/* A row, so that a list of the items can stand beside the paper. */}
      <div className="flex min-h-0 flex-1 gap-4">
        <Paper number={index + 1} item={item} exercise={exercise} tempo={practice.tempo} />
      </div>
      {/* Under the whole row above and not under the paper alone, so it stays where it is whatever stands beside the paper. */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <Button variant="secondary" size="icon" aria-label="Previous exercise" disabled={practice.isFirst} onClick={() => practice.go(index - 1)}>
          <ArrowLeft aria-hidden />
        </Button>
        <PractiseMetronome tempo={practice.tempo} itemTempo={item.tempo} onTempo={practice.tryTempo} keepRunning={keepsRunning(routine)} onKeepRunning={onKeepRunning} />
        {practice.isLast ? (
          <Button onClick={onLeave}>Finish</Button>
        ) : (
          <Button onClick={() => practice.go(index + 1)}>
            Next
            <ArrowRight aria-hidden />
          </Button>
        )}
      </div>
    </div>
  )
}

/**
 * The item being practised, on paper as on the routine sheet: its number and name, its note, then its
 * notation with `tempo` as the tempo mark. An exercise longer than the screen scrolls inside the paper.
 */
function Paper({ number, item, exercise, tempo }: FoundItem & { number: number; tempo: number }) {
  const paper = useRef<HTMLElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const inset = useStaffInset(paper, text)
  // Each item is shown from its top, wherever the one before it was scrolled to.
  useLayoutEffect(() => {
    paper.current!.scrollTop = 0
  }, [item.id])
  return (
    <article ref={paper} className="min-h-0 min-w-0 flex-1 overflow-auto rounded-lg bg-paper p-5 text-paper-fg">
      <div ref={text} style={{ paddingLeft: inset }}>
        <h2 className="text-3xl font-bold">
          {number}. {exercise.title}
        </h2>
        {item.note && <p className="mt-1 text-lg text-paper-fg-muted italic">{item.note}</p>}
      </div>
      <ItemScore exercise={exercise} tempo={tempo} scale={1.5} />
    </article>
  )
}
