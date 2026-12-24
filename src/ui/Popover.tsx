import { clsx } from "clsx";
import { type ComponentProps, useLayoutEffect, useRef } from "react";
import { useEscape } from "./useEscape";

const ALIGN = {
  start: "left-0",
  center: "left-1/2 -translate-x-1/2",
};

export interface PopoverProps extends ComponentProps<"div"> {
  open: boolean;
  onClose: () => void;
  /** Which part of the anchor the panel lines up with. */
  align?: keyof typeof ALIGN;
}

/** Room kept between the panel and the screen's sides, in px. */
const SCREEN_MARGIN = 8;

/**
 * A panel below its anchor. Place it next to the trigger inside a `relative`
 * wrapper. Moves sideways to stay on screen. Closes on Escape and on a tap
 * anywhere outside it.
 */
export function Popover({ open, ...props }: PopoverProps) {
  return open ? <OpenPopover {...props} /> : null;
}

function OpenPopover({
  onClose,
  align = "start",
  className,
  ...props
}: Omit<PopoverProps, "open">) {
  const panel = useRef<HTMLDivElement>(null);
  // The release of a long press that opened the panel lands on the backdrop too: only a press that began there closes.
  const pressedBackdrop = useRef(false);
  useEscape(true, onClose);
  useLayoutEffect(() => {
    const el = panel.current!;
    const opener = document.activeElement;
    el.style.marginLeft = "";
    const { left, right } = el.getBoundingClientRect();
    const shift = Math.max(
      SCREEN_MARGIN - left,
      Math.min(0, window.innerWidth - SCREEN_MARGIN - right),
    );
    el.style.marginLeft = `${shift}px`;
    return () => {
      if (el.contains(document.activeElement) && opener instanceof HTMLElement)
        opener.focus();
    };
  }, []);
  return (
    <>
      {/* On click, not press: closing on the press would let the rest of the tap reach what is underneath. */}
      <div
        data-testid="popover-backdrop"
        className="fixed inset-0 z-40"
        onPointerDown={() => {
          pressedBackdrop.current = true;
        }}
        onClick={() => {
          if (pressedBackdrop.current) onClose();
        }}
      />
      <div
        ref={panel}
        className={clsx(
          "absolute top-full z-40 mt-2 flex gap-1.5 rounded-lg border border-border bg-surface p-1.5 shadow-lg",
          ALIGN[align],
          className,
        )}
        {...props}
      />
    </>
  );
}
