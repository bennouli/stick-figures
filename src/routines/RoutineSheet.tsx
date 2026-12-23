import { type FindExercise, foundItems, type Routine, routineName } from './model'
import { SheetItem, SheetPage } from './SheetPage'
import { useSheetLayout } from './sheetLayout'
import { useItemsAbove } from './useItemsAbove'

/**
 * A routine drawn as one music sheet: its name, then each item in order with the item tempo as its tempo
 * mark. One continuous sheet without pages; an empty routine is a blank page with its name.
 *
 * The sheet is `useSheetWidth` wide and at least one A4 page of that width high. Until its width is
 * known it is a blank page of the least width: what is on it would be laid out again a moment later.
 *
 * With `cut`, a height of the sheet in its own pixels, only the items that reach above it are drawn: all
 * a thumbnail shows. `roomBelow` is the `SheetPage`'s.
 */
export function RoutineSheet({ routine, find, cut, roomBelow }: { routine: Routine; find: FindExercise; cut?: number; roomBelow?: number }) {
  const items = foundItems(routine, find)
  const { leastWidth, width } = useSheetLayout(routine, find)
  const above = useItemsAbove(
    cut,
    items.map(({ item }) => item.id),
    routine,
  )
  return (
    <SheetPage width={width} roomBelow={roomBelow}>
      <h2 className="text-center text-3xl font-bold">{routineName(routine)}</h2>
      {items.length === 0 && <p className="mt-24 text-center text-xl text-paper-fg-muted">Empty routine</p>}
      <ol ref={above.list} className="mt-6 flex flex-col gap-5">
        {items.slice(0, above.shown).map(({ item, exercise }, i) => (
          <li key={item.id} className="py-1">
            <SheetItem heading="h3" number={i + 1} item={item} exercise={exercise} tempo={item.tempo} leastWidth={leastWidth} onDrawn={cut === undefined ? undefined : () => above.onDrawn(item.id)} />
          </li>
        ))}
      </ol>
    </SheetPage>
  )
}
