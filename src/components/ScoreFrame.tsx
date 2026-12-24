import type { ReactNode } from "react";

/** What the frame puts beside notation, left and right together, in px: its `p-2`. */
export const SCORE_FRAME_SIDES = 16;

/**
 * The paper card notation sits on; also shown while alphaTab loads. Notation wider than the card scrolls
 * inside it. With `spills` it reaches out of the card instead, and what holds the card scrolls or grows.
 */
export function ScoreFrame({
  spills = false,
  children,
}: {
  spills?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`min-h-32 rounded-xl bg-paper p-2 text-paper-fg ${spills ? "" : "overflow-x-auto"}`}
    >
      {children}
    </div>
  );
}

/** The card while its notation is not drawn yet. */
export function ScoreLoading() {
  return <ScoreFrame>Loading notation…</ScoreFrame>;
}
