import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  restrictToParentElement,
  restrictToVerticalAxis,
} from "@dnd-kit/modifiers";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useId } from "react";
import { ItemRow } from "./ItemRow";
import { type FoundItem, moveItem, type Routine } from "./model";

interface Props {
  /** The items to show, each with its exercise, in the routine's order. */
  items: FoundItem[];
  /** Asks for a change to the routine the items are of. Nothing is changed here. */
  onEdit: (edit: (routine: Routine) => Routine) => void;
}

/**
 * A routine's items in edit state, one row each, numbered as on the routine sheet. A row is dragged to
 * another place by its handle, with a mouse, a finger or the keyboard. It goes no further than the first
 * and the last place.
 */
export function ItemList({ items, onEdit }: Props) {
  const id = useId();
  const sensors = useSensors(
    useSensor(MouseSensor),
    useSensor(TouchSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  if (items.length === 0)
    return (
      <p className="rounded-xl bg-surface px-6 py-8 text-center text-fg-muted">
        This routine is empty.
      </p>
    );

  const drop = ({ active, over }: DragEndEvent) => {
    // Rows are known by their item's id, so the move is right also when an item without a row lies between.
    if (over)
      onEdit((routine) =>
        moveItem(routine, String(active.id), String(over.id)),
      );
  };

  // A dragged row is moved inside whatever scrolls the list, so where it is counts as something to scroll to.
  // Below the list's end it would make that longer: held at the lower edge, the list scrolled on after the
  // row for as long as it was held. So a row stays inside the list.
  const modifiers = [restrictToVerticalAxis, restrictToParentElement];

  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={modifiers}
      accessibility={{ announcements: announcements(items) }}
      onDragEnd={drop}
    >
      <SortableContext
        items={items.map(({ item }) => item.id)}
        strategy={verticalListSortingStrategy}
      >
        <ol
          aria-label="Exercises in this routine"
          className="flex flex-col gap-2"
        >
          {items.map((found, i) => (
            <ItemRow
              key={found.item.id}
              number={i + 1}
              found={found}
              onEdit={onEdit}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

/** What a screen reader is told while a row is moved with the keyboard: the exercise and the place, not ids. */
function announcements(items: FoundItem[]): Announcements {
  const name = (id: UniqueIdentifier) =>
    items.find(({ item }) => item.id === id)?.exercise.title ?? "Exercise";
  const place = (id: UniqueIdentifier) =>
    `place ${items.findIndex(({ item }) => item.id === id) + 1} of ${items.length}`;
  return {
    onDragStart: ({ active }) =>
      `Picked up ${name(active.id)}, at ${place(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${name(active.id)} is at ${place(over.id)}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${name(active.id)} was dropped at ${place(over.id)}.`
        : `${name(active.id)} was dropped.`,
    onDragCancel: ({ active }) =>
      `Moving ${name(active.id)} was cancelled. It is back at ${place(active.id)}.`,
  };
}
