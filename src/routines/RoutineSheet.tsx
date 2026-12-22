import { ItemScore } from './ItemScore'
import { type FindExercise, foundItems, type Routine, routineName } from './model'

/** The routine sheet's width at full size. A thumbnail is this sheet, shrunk. */
export const SHEET_WIDTH = 760
/** An A4 page's height for a width of one. Only thumbnails are cut to it; the sheet itself has no pages. */
export const A4 = 297 / 210

/**
 * A routine drawn as one music sheet: its name, then each item in order with the item tempo as its tempo
 * mark. One continuous sheet without pages; an empty routine is a blank page with its name.
 */
export function RoutineSheet({ routine, find }: { routine: Routine; find: FindExercise }) {
  const items = foundItems(routine, find)
  return (
    <article className="bg-paper px-10 py-8 text-paper-fg" style={{ width: SHEET_WIDTH, minHeight: SHEET_WIDTH * A4 }}>
      <h2 className="text-center text-3xl font-bold">{routineName(routine)}</h2>
      {items.length === 0 && <p className="mt-24 text-center text-xl text-paper-fg-muted">Empty routine</p>}
      <ol className="mt-6 flex flex-col gap-5">
        {items.map(({ item, exercise }, i) => (
          <li key={item.id} className="py-1">
            <p className="px-2">
              <span className="font-bold">
                {i + 1}. {exercise.title}
              </span>
              {item.note && <span className="ml-3 text-sm text-paper-fg-muted italic">{item.note}</span>}
            </p>
            <ItemScore exercise={exercise} tempo={item.tempo} />
          </li>
        ))}
      </ol>
    </article>
  )
}
