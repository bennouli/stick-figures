import { MinusIcon, PlusIcon } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCoveredBySidebar } from "./coveredBySidebar";
import { higherLevel, lowerLevel, ZOOM_LEVELS, type ZoomLevel } from "./zoom";

/** The room between the zoom control and the edges of the paper's area, in px. */
const EDGE = 12;
/**
 * How far up from the bottom of the paper's area the zoom control reaches, with some air above it, in px
 * of the screen. A page keeps that much room below what is on it, so its last line scrolls out from under
 * the control.
 */
export const ROOM_FOR_ZOOM_CONTROL = 64;

interface Props {
  /** The scale the paper is drawn at, in percent. − and + step from it. */
  shown: number;
  /** The level the paper is at, where it is at one: the selector marks it. */
  level: ZoomLevel | undefined;
  onLevel: (level: ZoomLevel) => void;
  /** The scale that follows the paper's room: what the selector calls it, such as "Fit to screen". It is marked while the paper is at no level. */
  fitLabel: string;
  onFit: () => void;
}

/**
 * The zoom control of a paper: −, the scale as a percentage, +. The steps go to the next level below and
 * above the scale shown, and the percentage opens the selector: the scale that follows the room, then
 * every level, with the current choice marked. The routine sheet and the paper while practising both
 * have this one.
 */
export function ZoomControl({ shown, level, onLevel, fitLabel, onFit }: Props) {
  const lower = lowerLevel(shown);
  const higher = higherLevel(shown);
  return (
    <div
      role="group"
      aria-label="Zoom"
      className="pointer-events-auto ml-auto flex shrink-0 items-center gap-1 rounded-lg border border-border bg-surface p-1 shadow-lg"
    >
      <Button
        variant="ghost"
        size="icon"
        aria-label="Zoom out"
        disabled={lower === undefined}
        onClick={() => lower && onLevel(lower)}
      >
        <MinusIcon aria-hidden />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              aria-label={`Zoom ${shown} %, change`}
              className="min-w-16 tabular-nums"
            />
          }
        >
          {shown}&nbsp;%
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="center" className="w-auto">
          <DropdownMenuRadioGroup
            value={level ?? "fit"}
            onValueChange={(chosen: ZoomLevel | "fit") =>
              chosen === "fit" ? onFit() : onLevel(chosen)
            }
          >
            <DropdownMenuRadioItem value="fit" closeOnClick>
              {fitLabel}
            </DropdownMenuRadioItem>
            <DropdownMenuSeparator />
            {ZOOM_LEVELS.map((each) => (
              <DropdownMenuRadioItem
                key={each}
                value={each}
                closeOnClick
                className="tabular-nums"
              >
                {each}&nbsp;%
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Zoom in"
        disabled={higher === undefined}
        onClick={() => higher && onLevel(higher)}
      >
        <PlusIcon aria-hidden />
      </Button>
    </div>
  );
}

/**
 * Puts the zoom control over the bottom right corner of the paper's area, but never over a scrollbar or
 * under a floating sidebar. `scrollbar` is how thick the browser's scrollbars are, from `useRoom`.
 * The area is this element's positioned parent, and must not scroll itself: the paper inside it does.
 * The control is pushed to the right by an auto margin, so where the area is too narrow for all that it
 * stays at the left edge.
 */
export function OverCorner({
  scrollbar,
  children,
}: {
  scrollbar: number;
  children: ReactNode;
}) {
  const covered = useCoveredBySidebar();
  return (
    <div
      className="pointer-events-none absolute inset-x-0 flex"
      style={{
        bottom: scrollbar + EDGE,
        paddingLeft: EDGE,
        paddingRight: covered + scrollbar + EDGE,
      }}
    >
      {children}
    </div>
  );
}

/** A box that always has scrollbars, to learn how much room this browser's scrollbars take. It goes inside the paper's area. */
export function ScrollbarProbe({ ref }: { ref: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      aria-hidden
      className="invisible absolute size-16 overflow-scroll"
    />
  );
}
