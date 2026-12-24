import { cn } from "cn";
import { PlusIcon } from "lucide-react";
import { Link } from "react-router";
import { Button, buttonVariants } from "@/components/ui/button";
import { SwapMark } from "../swap/SwapMark";
import {
  type FindExercise,
  foundItems,
  itemCountText,
  routineName,
} from "./model";
import { routinePath } from "./paths";
import { A4 } from "./sheetLayout";
import { RoutineSheetThumbnail } from "./RoutineSheetThumbnail";
import type { ListedRoutine } from "./store";

/** The width of a tile's page. */
const PAGE = 200;

/** shadcn's ghost button, laid out as a page with its texts underneath. */
const tile = cn(
  buttonVariants({ variant: "ghost" }),
  "h-auto flex-col gap-2 rounded-xl p-2 text-base whitespace-normal",
);

/**
 * The routines as pages, like a files app. The last tile is a blank dashed page that starts a new routine.
 * The tile of a routine with a swap carries the mark beside its name (rule W3).
 */
export function Catalog({
  routines,
  find,
  onCreate,
}: {
  routines: ListedRoutine[];
  find: FindExercise;
  onCreate: () => void;
}) {
  return (
    <ul
      aria-label="Routines"
      className="grid justify-items-center gap-x-4 gap-y-8 page-pad"
      style={{ gridTemplateColumns: "repeat(auto-fill, minmax(13.5rem, 1fr))" }}
    >
      {routines.map(({ routine, swap }) => (
        <li key={routine.id}>
          <Link to={routinePath(routine.id)} className={tile}>
            <RoutineSheetThumbnail routine={routine} find={find} width={PAGE} />
            <span className="flex max-w-48 items-center gap-1.5">
              <span className="truncate font-semibold">
                {routineName(routine)}
              </span>
              {swap && <SwapMark />}
            </span>
            <span className="-mt-2 text-sm font-normal text-fg-muted">
              {itemCountText(foundItems(routine, find).length)}
            </span>
          </Link>
        </li>
      ))}
      <li>
        <Button variant="ghost" className={tile} onClick={onCreate}>
          <span
            className="flex items-center justify-center rounded-md border-2 border-dashed text-fg-muted"
            style={{ width: PAGE, height: PAGE * A4 }}
          >
            <PlusIcon aria-hidden className="size-10" />
          </span>
          <span className="font-semibold">New routine</span>
        </Button>
      </li>
    </ul>
  );
}
