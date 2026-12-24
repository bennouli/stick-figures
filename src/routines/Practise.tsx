import { ArrowLeftIcon, ArrowRightIcon, XIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { PlaybackSettingsPopover } from '../playback/PlaybackSettingsPopover'
import { PlayButton } from '../playback/PlayButton'
import type { PlaybackControls } from '../playback/usePlayback'
import { useSpaceBar } from '../playback/useSpaceBar'
import { type FindExercise, type FoundItem, foundItems, keepsRunning, type Routine, routineName } from './model'
import { PageViewer } from './PageViewer'
import { PractiseList } from './PractiseList'
import { PractiseMetronome } from './PractiseMetronome'
import { SheetItem, SheetPage } from './SheetPage'
import { A4, SHEET_WIDTH, useSheetLayout } from './sheetLayout'
import { SidebarLayout, SidebarToggle } from './Sidebar'
import { usePractice } from './usePractice'
import { fitWidthScale } from './zoom'

interface Props {
  /** The routine as it was when practice started, and what finds its exercises as they were then (rule E12). */
  routine: Routine
  find: FindExercise
  /** Practice is over: by Stop practising, or by Finish on the last item. */
  onLeave: () => void
  /** Keep running was toggled here. It is the routine's, and is stored at once. */
  onKeepRunning: (keepRunning: boolean) => void
}

/** The width of the sidebar with the list of items: room for a row's "{n}. {exercise name}". */
const LIST_WIDTH = 288
/** The least width the paper needs with the sidebar standing beside it. With less, the sidebar floats over it. */
const PAPER_MIN_WIDTH = 640

/**
 * Practising a routine: one exercise at a time on a page of the routine sheet, moved through by hand. It
 * takes the whole screen: a top bar, the paper, and one row with Previous, Play, the metronome and Next. The
 * whole routine is in the sidebar, which is hidden until it is asked for.
 */
export function Practise({ routine, find, onLeave, onKeepRunning }: Props) {
  const items = foundItems(routine, find)
  const practice = usePractice(items, keepsRunning(routine), onKeepRunning)
  const { index, item, exercise, playback } = practice
  useSpaceBar(playback)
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
      <SidebarLayout open={listOpen} id={listId} label="Exercise list" width={LIST_WIDTH} mainMinWidth={PAPER_MIN_WIDTH} sidebar={<PractiseList items={items} index={index} onGo={practice.go} />}>
        <Paper routine={routine} find={find} number={index + 1} item={item} exercise={exercise} tempo={practice.tempo} playback={playback} />
      </SidebarLayout>
      {/*
        Outside the layout above, so the sidebar neither narrows nor covers it. Nothing in it moves when the
        sidebar opens or closes or when the line about the next item comes and goes: that line has a place
        of its own, which is kept empty, and whose size does not follow what it says.
        Where the row is wide enough, the place is beside Next: the room left over is halved, one half
        before Play and one after the metronome, and the line has the second. Where it is not, the place is
        a line of its own above the row's right end. Wide enough is 77rem: the buttons and the metronome
        take about 915 px of it, which leaves the line some 150 px, two short lines.
        Below 60rem, a phone, a tablet held upright or a narrow window, the metronome does not fit between
        Previous and Next: it goes above them in rows of its own, and the line sits right above Next. Play
        and its settings stay between the two, where a phone of 320 px has just enough room for them.
      */}
      <div className="@container flex shrink-0 flex-wrap items-center justify-between gap-x-1 gap-y-3 sm:gap-x-3">
        <Button variant="secondary" size="icon" aria-label="Previous exercise" disabled={practice.isFirst} onClick={() => practice.go(index - 1)}>
          <ArrowLeftIcon aria-hidden />
        </Button>
        <span className="hidden flex-1 @[77rem]:block" />
        <div className="flex items-center gap-1 sm:gap-2">
          {/* The padding leaves room for "Loading": with more of it the button would grow for that word. */}
          <PlayButton playback={playback} className="h-11 px-2" />
          <PlaybackSettingsPopover exercise={exercise} className="size-11" />
        </div>
        <PractiseMetronome tempo={practice.tempo} itemTempo={item.tempo} onTempo={practice.tryTempo} keepRunning={practice.keepRunning} onKeepRunning={practice.setKeepRunning} />
        <div className="order-first flex min-h-5 min-w-0 basis-full justify-end @[77rem]:order-none @[77rem]:min-h-0 @[77rem]:flex-1 @[77rem]:basis-0">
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
      <span className="line-clamp-1 min-w-0 @[77rem]:line-clamp-2">
        Next: {number}. {title}
      </span>{' '}
      <span className="shrink-0 tabular-nums">at {tempo}</span>
    </p>
  )
}

/**
 * The item being practised, on the routine sheet's paper: as wide as the routine's sheet, with the item
 * as the sheet shows it, the same type and the same size of notation, and `tempo` as its tempo mark. So
 * an exercise stands to its paper while practising as it does in the read view, only larger.
 *
 * - The paper fills its area in height, but empty paper is never higher than an A4 page of its width:
 *   in an area higher than that, the paper is A4 and centred. Only an exercise that needs more makes it
 *   higher, and it is then scrolled. So a short exercise leaves no empty page to scroll.
 * - It starts at Fit to width: the paper is as wide as its area, and at most `FIT_WIDTH_MAX` px.
 * - Every item of a routine is on a page of one width, the sheet's, so the size does not change from
 *   item to item. The notations are measured for the sheet, all on entering practice and none again if
 *   the sheet was looked at before: moving to an item waits for no measuring.
 * - The zoom is kept from item to item. Nothing is stored: every entry into practice starts fitted.
 */
function Paper({ routine, find, number, item, exercise, tempo, playback }: FoundItem & { routine: Routine; find: FindExercise; number: number; tempo: number; playback: PlaybackControls }) {
  const { leastWidth, width } = useSheetLayout(routine, find)
  const page = width ?? SHEET_WIDTH
  return (
    <PageViewer width={page} fit={(room) => fitWidthScale(room, page)} fitLabel="Fit to width" showing={item.id}>
      {(room) => (
        <SheetPage width={width} leastHeight={Math.min(room.height, page * A4)} roomBelow={room.below}>
          <div className="py-1">
            <SheetItem heading="h2" number={number} item={item} exercise={exercise} tempo={tempo} leastWidth={leastWidth} playback={playback} />
          </div>
        </SheetPage>
      )}
    </PageViewer>
  )
}
