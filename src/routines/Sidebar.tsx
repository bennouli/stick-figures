/*
 * The sidebar: a list beside the paper that can be hidden, and that floats over the paper where the two
 * do not fit side by side. A layout primitive of the app; the rows come from whoever uses it.
 *
 * It is not shadcn's `sidebar`, which keeps its state in a cookie, floats below a fixed window width of
 * 768 px instead of where the two no longer fit, has one open state for wide and another for narrow, and
 * is pinned to the window's edge at full height. Nor is the floating placement shadcn's `sheet`: its scrim
 * covers the paper also when it is not modal, Escape in a row hides the whole sidebar, and its portal
 * mounts the rows anew when the placement changes.
 *
 * The contract:
 *
 * - The screen owns the state: `const [open, setOpen] = useState(<its default>)`, plus an id from `useId()`.
 *   The default is the screen's (edit state: open; practising: closed). Nothing is stored, so a new entry
 *   into the screen starts from the default again.
 * - `<SidebarLayout>` wraps the main content (its children: the paper) and takes the rows as `sidebar`.
 *   It is a flex item that fills its parent (`flex-1`), so the parent is a flex container with a height.
 *   What must not move when the sidebar opens, such as a row of controls under the paper, goes outside it.
 * - `<SidebarToggle>` is Show list / Hide list. The screen puts it wherever its own bar has room; it must
 *   be outside `<SidebarLayout>`, so the floating sidebar can never cover it.
 * - The sidebar is at the right edge and `width` px wide, never wider. The main content gets the rest:
 *   it is the one flex item of a row as high as the layout, so `min-w-0 flex-1` on it fills the room.
 *   The layout does not centre or size it.
 * - Standing or floating follows the width of the layout itself, never the window or its orientation:
 *   it floats when that width is less than `mainMinWidth + 24 + width`. Floating, it lies over the right
 *   of the main content, which then has the whole width. Either way it is the same element with the same
 *   children, so a change of width never opens or hides it and never resets what is in its rows.
 * - Hidden, it is not rendered at all, and the main content has the whole width.
 * - It never takes the focus, traps it, or hides on Escape or on a tap beside it: only the toggle hides
 *   it. The paper and the controls around it stay usable while it floats.
 * - Floating, it covers the right of the main content. What must stay in reach there asks
 *   `useCoveredBySidebar()` how many px that is and keeps out of them.
 */
import { cn } from "cn";
import { PanelRightCloseIcon, PanelRightOpenIcon } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CoveredBySidebar } from "./coveredBySidebar";

/** The room between the main content and the sidebar standing beside it, in px. */
const GAP = 24;

interface LayoutProps {
  /** Whether the sidebar is shown. The screen owns it. */
  open: boolean;
  /** The sidebar's element id: the same one its `SidebarToggle` gets as `controls`. */
  id: string;
  /** The sidebar's accessible name. */
  label: string;
  /** The sidebar's width in px. It never grows past it. */
  width: number;
  /** The least width in px the main content needs with the sidebar standing beside it. With less, the sidebar floats. */
  mainMinWidth: number;
  /** What the sidebar holds: the rows, and whatever belongs under them. */
  sidebar: ReactNode;
  /** The main content, which the sidebar stands beside or floats over. */
  children: ReactNode;
}

/** The main content with the sidebar at its right: beside it where both fit, over it where they do not. */
export function SidebarLayout({
  open,
  id,
  label,
  width,
  mainMinWidth,
  sidebar,
  children,
}: LayoutProps) {
  const layout = useRef<HTMLDivElement>(null);
  const available = useWidth(layout);
  // Until the width is known the sidebar stands, as it does where nothing is laid out at all.
  const floating = available > 0 && available < mainMinWidth + GAP + width;

  return (
    <div
      ref={layout}
      className="relative flex min-h-0 min-w-0 flex-1"
      style={{ gap: GAP }}
    >
      <div className="flex min-h-0 min-w-0 flex-1">
        <CoveredBySidebar value={open && floating ? width : 0}>
          {children}
        </CoveredBySidebar>
      </div>
      {open && (
        // One element for both placements: what is open or typed in a row outlives a rotation.
        <aside
          id={id}
          aria-label={label}
          data-placement={floating ? "floating" : "standing"}
          className={cn(
            "flex min-h-0 max-w-full shrink-0 flex-col gap-2 overflow-y-auto overscroll-contain",
            floating &&
              "absolute inset-y-0 right-0 z-10 rounded-xl border border-border bg-bg p-2 shadow-xl",
          )}
          style={{ width }}
        >
          {sidebar}
        </aside>
      )}
    </div>
  );
}

/** The width of an element, kept up to date. 0 until it is known. */
function useWidth(element: { current: HTMLElement | null }) {
  const [width, setWidth] = useState(0);
  // Measured before the first paint, so the sidebar never shows in the wrong place first.
  useLayoutEffect(() => {
    const el = element.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [element]);
  return width;
}

interface ToggleProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The `id` given to the `SidebarLayout`. */
  controls: string;
}

/**
 * Show list / Hide list: a button that discloses the sidebar. It keeps the focus when used, and tells
 * assistive technology whether the sidebar is shown and, while it is, which element it is.
 */
export function SidebarToggle({ open, onOpenChange, controls }: ToggleProps) {
  return (
    <Button
      variant="secondary"
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      onClick={() => onOpenChange(!open)}
    >
      {open ? (
        <PanelRightCloseIcon aria-hidden />
      ) : (
        <PanelRightOpenIcon aria-hidden />
      )}
      {open ? "Hide list" : "Show list"}
    </Button>
  );
}
