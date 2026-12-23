import { ArrowLeftIcon, ArrowRightIcon, XIcon } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useLeastWidth } from '../components/leastWidths'
import { ItemScore } from './ItemScore'
import { type FindExercise, type FoundItem, foundItems, keepsRunning, type Routine, routineName } from './model'
import { PractiseList } from './PractiseList'
import { PractiseMetronome } from './PractiseMetronome'
import { SidebarLayout, SidebarToggle } from './Sidebar'
import { usePractice } from './usePractice'
import { useRoom } from './useRoom'
import { useStaffInset } from './useStaffInset'
import type { ZoomLevel } from './zoom'
import { OverCorner, ScrollbarProbe, ZoomControl } from './ZoomControl'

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
/** The scale the notation is drawn at on the paper at 100 %. */
const SCALE = 1.5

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
 * notation with `tempo` as the tempo mark. The paper fills its area, with the zoom control over the
 * area's bottom right corner.
 *
 * - The notation is drawn at its own size and takes the width it needs: where the paper is narrower,
 *   as on a phone, the paper scrolls sideways. An exercise longer than the paper scrolls in it as well.
 * - Zooming scales the name, the note and the notation together. The notation is laid out for the room
 *   the paper has at that zoom, so zooming out puts more bars on a line and zooming in fewer.
 * - It starts at 100 % on every entry into practice and keeps its zoom from item to item. Nothing is stored.
 */
function Paper({ number, item, exercise, tempo }: FoundItem & { number: number; tempo: number }) {
  const area = useRef<HTMLDivElement>(null)
  const scrollbars = useRef<HTMLDivElement>(null)
  const { scrollbar } = useRoom(area, scrollbars)
  const paper = useRef<HTMLElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState<ZoomLevel>(100)
  const inset = useStaffInset(paper, text, zoom)
  const leastWidth = useLeastWidth([exercise], SCALE)
  // Each item is shown from its top left corner, wherever the one before it was scrolled to.
  useLayoutEffect(() => {
    paper.current!.scrollTop = 0
    paper.current!.scrollLeft = 0
  }, [item.id])
  return (
    <div ref={area} className="relative min-h-0 min-w-0 flex-1">
      <ScrollbarProbe ref={scrollbars} />
      {/*
        Isolated: the notation stacks its parts, and none of them may come to lie over the zoom control.
        The room below the content lets the last line be scrolled out from under the control.
      */}
      <article ref={paper} className="absolute inset-0 isolate overflow-auto rounded-lg bg-paper p-5 pb-16 text-paper-fg">
        {/* zoom, unlike a transform, also scales the room the content takes: the notation's host is the paper's width divided by it. */}
        <div style={{ zoom: zoom / 100 }}>
          {/* The text keeps to the paper's width where the notation is wider, and long words break. */}
          <div ref={text} className="wrap-anywhere" style={{ paddingLeft: inset }}>
            <h2 className="text-3xl font-bold">
              {number}. {exercise.title}
            </h2>
            {item.note && <p className="mt-1 text-lg text-paper-fg-muted italic">{item.note}</p>}
          </div>
          <ItemScore exercise={exercise} tempo={tempo} scale={SCALE} leastWidth={leastWidth} />
        </div>
      </article>
      <OverCorner scrollbar={scrollbar}>
        <ZoomControl shown={zoom} level={zoom} onLevel={setZoom} />
      </OverCorner>
    </div>
  )
}
