// PROTOTYPE: a routine drawn as one music sheet, and thumbnails cut from it.
import { clsx } from 'clsx'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { LazyScore as Score } from '../components/LazyScore'
import type { Exercise } from '../exercise/model'
import type { Item, Routine } from './shared'

/** The sheet's width at full size; its height follows A4. */
export const PAGE_W = 760
const A4 = 297 / 210

/** The exercise's notation with the item tempo as its tempo mark. */
export function ItemScore({ exercise, tempo, scale = 1.2 }: { exercise: Exercise; tempo: number; scale?: number }) {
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
  /** Practising: the item being practised is marked, the others fade. */
  current?: string
  onPick?: (index: number) => void
}

export function RoutineSheet({ routine, all, heading, footer, current, onPick }: SheetProps) {
  return (
    <div className="bg-paper px-10 py-8 text-paper-fg" style={{ width: PAGE_W, minHeight: PAGE_W * A4 }}>
      <h2 className="text-center text-3xl font-bold">{routine.name || 'Untitled'}</h2>
      {routine.items.length === 0 && !footer && <p className="mt-24 text-center text-xl text-paper-fg-muted">Empty routine</p>}
      <ol className="mt-6 flex flex-col gap-5">
        {routine.items.map((item, i) => {
          const ex = all.find((e) => e.id === item.exerciseId)
          return (
            <li
              key={item.id}
              data-item={item.id}
              onClick={onPick && (() => onPick(i))}
              className={clsx(
                'rounded-lg py-1 transition-opacity',
                onPick && 'cursor-pointer',
                current !== undefined && (item.id === current ? 'bg-paper-warn-soft outline-3 outline-paper-warn-ring' : 'opacity-35'),
              )}
            >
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

interface ShrunkProps {
  width: number
  /** Height / width of a fixed frame. Ignored with `fit`. */
  ratio?: number
  /** The frame is as tall as what it shows, within these heights. */
  fit?: { min: number; max: number }
  /** The width the content is drawn at before shrinking. */
  from?: number
  children: ReactNode
}

/** Something drawn at page width, shrunk to `width`, in a frame of fixed shape or one that follows its content. */
export function Shrunk({ width, ratio = A4, fit, from = PAGE_W, children }: ShrunkProps) {
  const inner = useRef<HTMLDivElement>(null)
  const [drawn, setDrawn] = useState(0)
  useEffect(() => {
    if (!fit || !inner.current) return
    const observer = new ResizeObserver(([entry]) => setDrawn(entry.contentRect.height))
    observer.observe(inner.current)
    return () => observer.disconnect()
  }, [fit])
  const scale = width / from
  const height = fit ? Math.min(fit.max, Math.max(fit.min, drawn * scale)) : width * ratio
  return (
    <div className="overflow-hidden rounded-lg bg-paper" style={{ width, height }}>
      <div ref={inner} aria-hidden className="pointer-events-none origin-top-left" style={{ width: from, transform: `scale(${scale})` }}>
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

const FIT = { min: 0.3, max: 1.3 }

/** One exercise's notation as a thumbnail, as tall as the notation is (within limits), so short ones stay small and long ones aren't cut. */
export function ExerciseThumb({ exercise, width, tempo = exercise.tempo.start }: { exercise: Exercise; width: number; tempo?: number }) {
  const fit = useMemo(() => ({ min: width * FIT.min, max: width * FIT.max }), [width])
  return (
    <Shrunk width={width} fit={fit} from={460}>
      <ItemScore exercise={exercise} tempo={tempo} scale={0.9} />
    </Shrunk>
  )
}
