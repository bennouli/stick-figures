import type { ReactNode, Ref } from "react";

interface Props {
  /** The picture's size on screen. */
  width: number;
  /**
   * Left out by a picture that is as tall as what it shows: that is known only once it is drawn, so the
   * picture writes its height to the paper itself, through `ref`. Drawing this again leaves it there.
   */
  height?: number;
  /** The width its content is laid out at, before it is shrunk to `width`. */
  drawnWidth: number;
  /** The paper as it is on screen: to tell whether it is in view, or to give it its height. */
  ref?: Ref<HTMLDivElement>;
  /** The content at the size it is laid out at: to measure it. */
  drawnRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}

/**
 * A picture on paper: what is laid out at `drawnWidth` is shown shrunk to `width`, and cut at `height`.
 * It cannot be tapped or read out; what it shows is named beside it.
 */
export function ScaledPaper({
  width,
  height,
  drawnWidth,
  ref,
  drawnRef,
  children,
}: Props) {
  return (
    <div
      ref={ref}
      className="overflow-hidden rounded-md bg-paper"
      style={{ width, height }}
    >
      <div
        ref={drawnRef}
        aria-hidden
        className="pointer-events-none origin-top-left"
        style={{ width: drawnWidth, transform: `scale(${width / drawnWidth})` }}
      >
        {children}
      </div>
    </div>
  );
}
