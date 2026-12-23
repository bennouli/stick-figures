import { ItemScore } from './ItemScore'
import { type FindExercise, foundItems, type Routine, routineName } from './model'
import { A4, SHEET_MARGIN, SHEET_SCALE, SHEET_WIDTH, useSheetLayout } from './sheetLayout'
import { useItemsAbove } from './useItemsAbove'

/**
 * A routine drawn as one music sheet: its name, then each item in order with the item tempo as its tempo
 * mark. One continuous sheet without pages; an empty routine is a blank page with its name.
 *
 * The sheet is `useSheetWidth` wide and at least one A4 page of that width high. Until its width is
 * known it is a blank page of the least width: what is on it would be laid out again a moment later.
 *
 * With `cut`, a height of the sheet in its own pixels, only the items that reach above it are drawn: all
 * a thumbnail shows.
 */
export function RoutineSheet({ routine, find, cut }: { routine: Routine; find: FindExercise; cut?: number }) {
  const items = foundItems(routine, find)
  const { leastWidth, width } = useSheetLayout(routine, find)
  const above = useItemsAbove(
    cut,
    items.map(({ item }) => item.id),
    routine,
  )
  const page = width ?? SHEET_WIDTH
  return (
    // Long words in a name or a note break rather than reach out of the sheet.
    <article className="relative bg-paper py-8 wrap-anywhere text-paper-fg" style={{ width: page, minHeight: page * A4, paddingInline: SHEET_MARGIN }}>
      <div className={width === undefined ? 'invisible' : undefined}>
        <h2 className="text-center text-3xl font-bold">{routineName(routine)}</h2>
        {items.length === 0 && <p className="mt-24 text-center text-xl text-paper-fg-muted">Empty routine</p>}
        <ol ref={above.list} className="mt-6 flex flex-col gap-5">
          {items.slice(0, above.shown).map(({ item, exercise }, i) => (
            <li key={item.id} className="py-1">
              <p className="px-2">
                <span className="font-bold">
                  {i + 1}. {exercise.title}
                </span>
                {item.note && <span className="ml-3 text-sm text-paper-fg-muted italic">{item.note}</span>}
              </p>
              <ItemScore exercise={exercise} tempo={item.tempo} scale={SHEET_SCALE} leastWidth={leastWidth} onDrawn={cut === undefined ? undefined : () => above.onDrawn(item.id)} />
            </li>
          ))}
        </ol>
      </div>
    </article>
  )
}
