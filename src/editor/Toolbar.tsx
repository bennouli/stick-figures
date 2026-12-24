import { clsx } from "clsx";
import { type Dispatch, useState } from "react";
import { type Duration, KIT, type Note } from "../exercise/model";
import { buttonBase, buttonVariant } from "../ui/buttonStyles";
import { Popover } from "../ui/Popover";
import { Toggle } from "../ui/Toggle";
import {
  type Action,
  type EditorState,
  focusNote,
  selectedDivision,
  selectedValue,
  TUPLET_DIVISIONS,
} from "./editorState";
import { TupletIcon } from "./TupletIcon";
import { useLongPress } from "./useLongPress";

// SMuFL "individual notes", so all values share one size and baseline.
const VALUES: { duration: Duration; glyph: string; name: string }[] = [
  { duration: 1, glyph: "\uE1D2", name: "Whole" },
  { duration: 2, glyph: "\uE1D3", name: "Half" },
  { duration: 4, glyph: "\uE1D5", name: "Quarter" },
  { duration: 8, glyph: "\uE1D7", name: "Eighth" },
  { duration: 16, glyph: "\uE1D9", name: "Sixteenth" },
  { duration: 32, glyph: "\uE1DB", name: "Thirty-second" },
];
/** A quarter note with the SMuFL augmentation dot: the dot button's icon, whatever value is selected. */
const DOTTED_QUARTER = "\uE1D5\uE1E7";
const ARTICULATIONS: {
  action: Action;
  name: string;
  glyph: string;
  on: (n: Note) => boolean;
}[] = [
  {
    action: { type: "accent", mark: "accent" },
    name: "Accent",
    glyph: "\uE4A0",
    on: (n) => n.accent === "accent",
  },
  {
    action: { type: "accent", mark: "marcato" },
    name: "Marcato",
    glyph: "\uE4AC",
    on: (n) => n.accent === "marcato",
  },
  // A notehead in parentheses.
  {
    action: { type: "ghost" },
    name: "Ghost note",
    glyph: "\uE0F5\uE0A4\uE0F6",
    on: (n) => !!n.ghost,
  },
];

/**
 * A square button showing a notation glyph. Size and baseline differ by glyph kind, so each picks one.
 * Clipped, because a music font's line box is far taller than the glyph and would take the neighbours' taps.
 */
const glyphBase =
  "inline-flex size-14 overflow-hidden items-center justify-center font-notation leading-none";
/**
 * Notes stand above their baseline: the padding puts it low enough to centre the thirty-second note,
 * the tallest, and every value's notehead on the same line as TupletIcon's.
 */
const noteGlyph = clsx(glyphBase, "pt-7 text-3xl");
/** Articulation marks are small in the notation font: draw them larger. */
const markGlyph = clsx(glyphBase, "text-5xl");

interface Props {
  state: EditorState;
  dispatch: Dispatch<Action>;
}

function TupletButton({ state, dispatch }: Props) {
  const division = selectedDivision(state);
  const [menu, setMenu] = useState(false);
  const press = useLongPress(
    () => dispatch({ type: "tuplet" }),
    () => setMenu(true),
  );
  return (
    <span className="relative inline-flex">
      <Toggle
        pressed={!!selectedValue(state).tuplet}
        aria-label={`${division}-tuplet`}
        title={`${division}-tuplet (long press to change)`}
        aria-haspopup="menu"
        className="inline-flex h-14 min-w-14 touch-none items-center justify-center px-2"
        {...press}
      >
        <TupletIcon n={division} />
      </Toggle>
      <Popover
        open={menu}
        onClose={() => setMenu(false)}
        align="center"
        role="menu"
        aria-label="Tuplet division"
      >
        {TUPLET_DIVISIONS.map((n) => (
          <button
            key={n}
            type="button"
            role="menuitemradio"
            aria-checked={division === n}
            aria-label={`${n}-tuplet`}
            className={clsx(
              buttonBase,
              buttonVariant("raised"),
              "inline-flex h-14 min-w-14 items-center justify-center rounded-xl px-2 aria-checked:bg-brand aria-checked:text-brand-fg",
            )}
            onClick={() => {
              setMenu(false);
              dispatch({ type: "tupletDivision", n });
            }}
          >
            <TupletIcon n={n} />
          </button>
        ))}
      </Popover>
    </span>
  );
}

function Articulation({ state, dispatch }: Props) {
  const note = focusNote(state);
  return (
    <div className="flex flex-none items-center gap-1.5">
      <span className="mr-0.5 text-xs whitespace-nowrap text-fg-muted">
        {note ? KIT[note.instrument].label : "Note"}
      </span>
      {ARTICULATIONS.map(({ action, name, glyph, on }) => (
        <Toggle
          key={name}
          pressed={!!note && on(note)}
          disabled={!note}
          aria-label={name}
          title={name}
          className={markGlyph}
          onClick={() => dispatch(action)}
        >
          {glyph}
        </Toggle>
      ))}
    </div>
  );
}

/** Note values, dot, tuplet and articulation, always above the sheet. */
export function Toolbar({ state, dispatch }: Props) {
  const selected = selectedValue(state);
  return (
    <div
      role="toolbar"
      aria-label="Note value and articulation"
      className="flex flex-none flex-wrap items-center gap-x-2.5 gap-y-2"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {VALUES.map(({ duration, glyph, name }) => (
          <Toggle
            key={duration}
            pressed={selected.duration === duration}
            aria-label={name}
            title={name}
            className={noteGlyph}
            onClick={() => dispatch({ type: "value", duration })}
          >
            {glyph}
          </Toggle>
        ))}
        <Toggle
          pressed={selected.dots === 1}
          aria-label="Dotted"
          title="Dotted"
          className={noteGlyph}
          onClick={() => dispatch({ type: "dot" })}
        >
          {DOTTED_QUARTER}
        </Toggle>
        <TupletButton state={state} dispatch={dispatch} />
      </div>
      <span className="mx-1 my-1.5 w-px flex-none self-stretch bg-border" />
      <Articulation state={state} dispatch={dispatch} />
    </div>
  );
}
