import { ArrowLeftIcon, ArrowRightIcon, XIcon } from 'lucide-react'
import { type RefObject, useId, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ItemScore } from './ItemScore'
import { type FindExercise, type FoundItem, foundItems, keepsRunning, type Routine, routineName } from './model'
import { notationScale } from './notationScale'
import { PractiseList } from './PractiseList'
import { PractiseMetronome } from './PractiseMetronome'
import { SidebarLayout, SidebarToggle } from './Sidebar'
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

/** The width of the sidebar with the list of items: room for a row's "{n}. {exercise name}" and its tempo. */
const LIST_WIDTH = 288
/** The least width the paper needs with the sidebar standing beside it. With less, the sidebar floats over it. */
const PAPER_MIN_WIDTH = 640

/**
 * Practising a routine: one exercise at a time on paper, moved through by hand. It takes the whole
 * screen: a top bar, the paper, and one row with Previous, the metronome and Next. The whole routine is
 * in the sidebar, which is hidden until it is asked for.
 */
export function Practise({ routine, find, onLeave, onKeepRunning }: Props) {
  const items = foundItems(routine, find)
  const practice = usePractice(items, keepsRunning(routine))
  const { index, item, exercise } = practice
  // Closed on every entry into practice, at every width, and kept only as long as this practice lasts.
  const [listOpen, setListOpen] = useState(false)
  const listId = useId()
  const next = items.at(index + 1)
  return (
    <div className="flex h-full flex-col gap-4 page-pad page-pt">
      {/* On a phone the two buttons leave the name no room beside them, so it has a row of its own below. */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <Button variant="secondary" onClick={onLeave}>
          <XIcon aria-hidden />
          Stop practising
        </Button>
        <h1 className="order-last min-w-0 basis-full truncate text-xl font-bold sm:order-none sm:flex-1 sm:basis-0 sm:px-2">
          {routineName(routine)}
          <span className="ml-3 font-normal text-fg-muted">
            {index + 1} of {practice.count}
          </span>
        </h1>
        <SidebarToggle open={listOpen} onOpenChange={setListOpen} controls={listId} />
      </header>
      <SidebarLayout open={listOpen} id={listId} label="Exercise list" width={LIST_WIDTH} mainMinWidth={PAPER_MIN_WIDTH} sidebar={<PractiseList items={items} index={index} tempoOf={practice.tempoOf} onGo={practice.go} />}>
        <Paper number={index + 1} item={item} exercise={exercise} tempo={practice.tempo} />
      </SidebarLayout>
      {/*
        Outside the layout above, so the sidebar neither narrows nor covers it. Nothing in it moves when the
        sidebar opens or closes or when the line about the next item comes and goes: that line has a place
        of its own, which is kept empty, and whose size does not follow what it says.
        Where the row is wide enough, the place is beside Next: the room left over is halved, one half
        before the metronome and one after it, and the line has the second. Where it is not, the place is
        a line of its own above the row's right end. Wide enough is 64rem (@5xl): the buttons and the
        metronome take about 730 px of it, which leaves the line some 150 px, two short lines.
        Below 48rem (@3xl), a phone or a narrow window, the metronome does not fit between Previous and
        Next: it goes above them in rows of its own, and the line sits right above Next.
      */}
      <div className="@container flex shrink-0 flex-wrap items-center justify-between gap-3">
        <Button variant="secondary" size="icon" aria-label="Previous exercise" disabled={practice.isFirst} onClick={() => practice.go(index - 1)}>
          <ArrowLeftIcon aria-hidden />
        </Button>
        <span className="hidden flex-1 @5xl:block" />
        <PractiseMetronome tempo={practice.tempo} itemTempo={item.tempo} onTempo={practice.tryTempo} keepRunning={keepsRunning(routine)} onKeepRunning={onKeepRunning} />
        <div className="order-first flex min-h-5 min-w-0 basis-full justify-end @5xl:order-none @5xl:min-h-0 @5xl:flex-1 @5xl:basis-0">
          {/* With the sidebar open its rows say what comes next. */}
          {!listOpen && next && <UpNext number={index + 2} title={next.exercise.title} tempo={practice.tempoOf(next.item)} />}
        </div>
        {/* Both as wide as each other, so the row is the same on the last item as on the others. */}
        {practice.isLast ? (
          <Button className="min-w-20" onClick={onLeave}>
            Finish
          </Button>
        ) : (
          <Button className="min-w-20" onClick={() => practice.go(index + 1)}>
            Next
            <ArrowRightIcon aria-hidden />
          </Button>
        )}
      </div>
    </div>
  )
}

/**
 * What comes next and at which tempo, in the place beside Next. The name gives way where the place is
 * too small for it, on two lines at most beside Next and on one in a line of its own; the tempo is always
 * shown in full.
 */
function UpNext({ number, title, tempo }: { number: number; title: string; tempo: number }) {
  return (
    <p className="flex min-w-0 items-end gap-1 text-right text-sm text-fg-muted">
      <span className="line-clamp-1 min-w-0 @5xl:line-clamp-2">
        Next: {number}. {title}
      </span>{' '}
      <span className="shrink-0 tabular-nums">at {tempo}</span>
    </p>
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
  const scale = notationScale(useInsideWidth(paper))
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
      <ItemScore exercise={exercise} tempo={tempo} scale={scale} />
    </article>
  )
}

/**
 * How wide the inside of `box` is, in px, and 0 until it is measured: its width without its paddings.
 * A scrollbar does not count, so that a scale chosen from this width cannot bring one and lose it in turns.
 */
function useInsideWidth(box: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => {
      const style = getComputedStyle(el)
      setWidth(Math.max(0, el.offsetWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [box])
  return width
}
