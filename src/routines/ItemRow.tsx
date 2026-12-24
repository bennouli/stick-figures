import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "cn";
import { GripVerticalIcon, XIcon } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { ExerciseThumbnail } from "./ExerciseThumbnail";
import { ItemNote } from "./ItemNote";
import { ItemTempo } from "./ItemTempo";
import {
  type FoundItem,
  removeItem,
  type Routine,
  setItemNote,
  setItemTempo,
} from "./model";

/** The width of the notation's picture in a row. */
const THUMBNAIL_WIDTH = 110;

interface Props {
  /** The row's number, as on the routine sheet. */
  number: number;
  found: FoundItem;
  onEdit: (edit: (routine: Routine) => Routine) => void;
}

/**
 * One routine item in edit state: its handle, its notation as a picture, "{n}. {exercise name}", its
 * note, its item tempo and a way to remove it. The name is the exercise's and is not edited here.
 */
export function ItemRow({ number, found: { item, exercise }, onEdit }: Props) {
  const titleId = useId();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
    isSorting,
    newIndex,
  } = useSortable({ id: item.id });
  // While a row is being dragged, every row already shows the number it would have if it were dropped now.
  const shownNumber = isSorting ? newIndex + 1 : number;

  return (
    <li
      ref={setNodeRef}
      aria-labelledby={titleId}
      className={cn(
        "relative flex items-start gap-3 rounded-xl bg-surface py-3 pr-3",
        isDragging && "z-10 outline-2 outline-brand-ring",
      )}
      // Moved only. The whole transform also scales a dragged row to the size of the row it is over, and
      // rows differ in height: a row was stretched or squeezed there, and stretched it reached out of the list.
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      {/* Only the handle drags the row. A finger on it must not scroll the list, hence touch-none. */}
      <Button
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        variant="ghost"
        size="icon"
        className="ml-1 h-auto cursor-grab touch-none self-stretch text-fg-muted"
      >
        <GripVerticalIcon />
        <span className="sr-only">Drag to reorder</span>
      </Button>
      <div className="flex shrink-0 items-center self-stretch rounded-md bg-paper">
        <ExerciseThumbnail
          exercise={exercise}
          width={THUMBNAIL_WIDTH}
          tempo={item.tempo}
        />
      </div>
      <div className="min-w-0 flex-1">
        {/* The title's line. Where the row is too narrow for it, tempo and remove go under the title. */}
        <div className="flex flex-wrap items-start justify-end gap-2">
          <p id={titleId} className="min-w-24 flex-1 py-1 font-semibold">
            {shownNumber}. {exercise.title}
          </p>
          <ItemTempo
            tempo={item.tempo}
            onChange={(tempo) =>
              onEdit((routine) => setItemTempo(routine, item.id, tempo))
            }
          />
          <Button
            variant="destructive"
            size="icon"
            aria-label="Remove from routine"
            onClick={() => onEdit((routine) => removeItem(routine, item.id))}
          >
            <XIcon />
          </Button>
        </div>
        <ItemNote
          note={item.note}
          onChange={(note) =>
            onEdit((routine) => setItemNote(routine, item.id, note))
          }
        />
      </div>
    </li>
  );
}
