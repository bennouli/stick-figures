// PROTOTYPE: a routine drawn as one music sheet, and thumbnails cut from it.
import { type ReactNode, useMemo } from 'react'
import { LazyScore as Score } from '../components/LazyScore'
import type { Exercise } from '../exercise/model'
import type { Item, Routine } from './shared'

/** The sheet's width at full size; its height follows A4. */
export const PAGE_W = 760
const A4 = 297 / 210

/** The exercise's notation with the item tempo as its tempo mark. */
function ItemScore({ exercise, tempo, scale = 1.2 }: { exercise: Exercise; tempo: number; scale?: number }) {
  const shown = useMemo(() => ({ ...exercise, tempo: { ...exercise.tempo, start: tempo } }), [exercise, tempo])
  return <Score exercise={shown} scale={scale} />
}

interface SheetProps {
  routine: Routine
  all: Exercise[]
  /** What stands above each exercise. Default: number, title and note as plain text. */
  heading?: (item: Item, index: number, exercise: Exercise | undefined) => ReactNode
  /** Goes after the last exercise, on the page. */
  footer?: ReactNode
}

export function RoutineSheet({ routine, all, heading, footer }: SheetProps) {
  return (
    <div className="bg-paper px-10 py-8 text-paper-fg" style={{ width: PAGE_W, minHeight: PAGE_W * A4 }}>
      <h2 className="text-center text-3xl font-bold">{routine.name || 'Untitled'}</h2>
      {routine.items.length === 0 && !footer && <p className="mt-24 text-center text-xl text-paper-fg-muted">Empty routine</p>}
      <ol className="mt-6 flex flex-col gap-5">
        {routine.items.map((item, i) => {
          const ex = all.find((e) => e.id === item.exerciseId)
          return (
            <li key={item.id}>
              {heading ? (
                heading(item, i, ex)
              ) : (
                <p className="px-2">
                  <span className="font-bold">
                    {i + 1}. {ex?.title ?? 'Missing exercise'}
                  </span>
                  {item.note && <span className="ml-3 text-sm text-paper-fg-muted italic">{item.note}</span>}
                </p>
              )}
              {ex && <ItemScore exercise={ex} tempo={item.tempo} />}
            </li>
          )
        })}
      </ol>
      {footer}
    </div>
  )
}

/** Something drawn at page width, shrunk to `width` and cut to `ratio` (height / width). */
export function Shrunk({ width, ratio = A4, from = PAGE_W, children }: { width: number; ratio?: number; from?: number; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg bg-paper" style={{ width, height: width * ratio }}>
      <div aria-hidden className="pointer-events-none origin-top-left" style={{ width: from, transform: `scale(${width / from})` }}>
        {children}
      </div>
    </div>
  )
}

/** Page one of the routine's sheet, as a thumbnail. */
export function SheetThumb({ routine, all, width }: { routine: Routine; all: Exercise[]; width: number }) {
  return (
    <Shrunk width={width}>
      <RoutineSheet routine={routine} all={all} />
    </Shrunk>
  )
}

/** The start of one exercise's notation, as a thumbnail. */
export function ExerciseThumb({ exercise, width }: { exercise: Exercise; width: number }) {
  return (
    <Shrunk width={width} ratio={0.42} from={460}>
      <ItemScore exercise={exercise} tempo={exercise.tempo.start} scale={0.9} />
    </Shrunk>
  )
}
