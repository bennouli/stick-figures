import type { FoundItem } from './model'

/** A routine's items in edit state, one row each, numbered as on the routine sheet. */
export function ItemList({ items }: { items: FoundItem[] }) {
  if (items.length === 0) return <p className="rounded-2xl bg-surface px-6 py-8 text-center text-fg-muted">This routine is empty.</p>
  return (
    <ol aria-label="Exercises in this routine" className="flex flex-col gap-2">
      {items.map(({ item, exercise }, i) => (
        <li key={item.id} className="rounded-2xl bg-surface px-4 py-3 font-semibold">
          {i + 1}. {exercise.title}
        </li>
      ))}
    </ol>
  )
}
