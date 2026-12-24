import { AlphaTabApi, model, NotationElement } from "@coderline/alphatab";
import { clsx } from "clsx";
import {
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { alphaTabSettings } from "../components/alphaTabSettings";
import type { Exercise } from "../exercise/model";
import { toAlphaTex } from "../exercise/toAlphaTex";
import { Playhead } from "../playback/Playhead";
import type { PlaybackControls } from "../playback/usePlayback";
import { type Cursor, normalize, voiceOf } from "./sheet";
import {
  barMarks,
  type BarMark,
  infoLine,
  isTap,
  minSheetHeight,
  nearestBeat,
  pickVoice,
  type Point,
  type Rect,
  scrollTarget,
} from "./surfaceGeometry";
import type { VoiceMode } from "./voices";

/** Narrowest cursor box, in px (rests and append positions are thin). */
const MIN_CURSOR_W = 18;
/** What the sheet's minimum height always leaves free on a short screen: the toolbar and a row of note buttons. */
const ROOM_BESIDE_SHEET = "13rem";

interface Props {
  ex: Exercise;
  voices: VoiceMode;
  cursor: Cursor;
  onSelect: (c: Cursor) => void;
  controls: boolean;
  onToggleControls: () => void;
  /** Playback of `ex`: while it plays, the playhead moves through the sheet and the sheet follows it. */
  playback?: Pick<PlaybackControls, "state" | "position">;
}

interface Layout {
  /** What has drawn the notation. */
  score: AlphaTabApi | null;
  cursor: Rect | null;
  marks: (BarMark & Rect)[];
  minHeight: number | undefined;
}

// --- alphaTab lookups ---------------------------------------------------------------

/** The rendered beats of a bar's voice, without grace notes (the model keeps those on the beat). */
const renderedBar = (a: AlphaTabApi, measure: number): model.Bar | undefined =>
  a.score?.tracks[0]?.staves[0]?.bars[measure];
const renderedBeats = (
  a: AlphaTabApi,
  measure: number,
  voice: 0 | 1,
): model.Beat[] =>
  (renderedBar(a, measure)?.voices[voice]?.beats ?? []).filter(
    (b) => b.graceType === 0,
  );

const boundsOf = (a: AlphaTabApi, b: model.Beat | undefined) =>
  (b && a.boundsLookup?.findBeat(b)) || null;

/** A box over the staff at the beat's x. */
function staffBox(
  a: AlphaTabApi,
  b: model.Beat | undefined,
  after = false,
): Rect | null {
  const bb = boundsOf(a, b);
  if (!bb) return null;
  const r = bb.realBounds;
  const staff = bb.barBounds.realBounds;
  return {
    x: after ? r.x + r.w : r.x,
    y: staff.y,
    w: after ? MIN_CURSOR_W : Math.max(r.w, MIN_CURSOR_W),
    h: staff.h,
  };
}

/** The cursor beat; an empty voice shows its first filler rest; the append position sits after the last beat. */
function cursorBox(a: AlphaTabApi, ex: Exercise, c: Cursor): Rect | null {
  const rendered = renderedBeats(a, c.measure, c.voice);
  const count = voiceOf(ex.measures[c.measure], c.voice).length;
  if (count === 0) return staffBox(a, rendered[0]);
  if (c.beat < count) return staffBox(a, rendered[c.beat]);
  return staffBox(a, rendered[count - 1], true);
}

function measure(a: AlphaTabApi, ex: Exercise, c: Cursor): Layout {
  const marks = barMarks(ex).flatMap((m) => {
    const bar = boundsOf(a, renderedBeats(a, m.measure, 0)[0])?.barBounds
      .realBounds;
    return bar ? [{ ...m, x: bar.x, y: bar.y, w: bar.w, h: bar.h }] : [];
  });
  const systems = a.boundsLookup?.staffSystems.map((s) => s.realBounds) ?? [];
  return {
    score: a,
    cursor: cursorBox(a, ex, c),
    marks,
    minHeight: minSheetHeight(systems),
  };
}

/** The beat under a tap: the bar from alphaTab, the voice by height, the beat by x. */
function hitTest(a: AlphaTabApi, ex: Exercise, p: Point): Cursor | null {
  const hit = a.boundsLookup?.getBeatAtPos(p.x, p.y);
  const staff = hit && boundsOf(a, hit)?.barBounds.realBounds;
  if (!hit || !staff) return null;
  const mi = hit.voice.bar.index;
  const voice = pickVoice(p.y, staff, voiceOf(ex.measures[mi], 1).length > 0);
  const count = voiceOf(ex.measures[mi], voice).length;
  if (count === 0) return { measure: mi, voice, beat: 0 };
  const rects = renderedBeats(a, mi, voice).map(
    (b) => boundsOf(a, b)?.realBounds,
  );
  return {
    measure: mi,
    voice,
    beat: Math.min(nearestBeat(p.x, rects), count - 1),
  };
}

// --- hooks ---------------------------------------------------------------------------------

function useAlphaTab(host: RefObject<HTMLDivElement | null>) {
  const api = useRef<AlphaTabApi | null>(null);
  useEffect(() => {
    const a = new AlphaTabApi(
      host.current!,
      alphaTabSettings(1.3, [
        NotationElement.ScoreTitle,
        NotationElement.EffectDynamics,
        NotationElement.EffectTempo,
      ]),
    );
    api.current = a;
    return () => {
      a.destroy();
      api.current = null;
    };
  }, [host]);
  return api;
}

/** Re-measures cursor, bar marks and min height after every render and cursor move. */
function useLayout(
  api: RefObject<AlphaTabApi | null>,
  ex: Exercise,
  cursor: Cursor,
): Layout {
  const [layout, setLayout] = useState<Layout>({
    score: null,
    cursor: null,
    marks: [],
    minHeight: undefined,
  });
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const update = () => setLayout(measure(a, ex, cursor));
    a.renderFinished.on(update);
    update();
    return () => a.renderFinished.off(update);
  }, [api, ex, cursor]);
  return layout;
}

/** Whether what scrolls by itself may glide, or has to jump (rule H4). */
const mayGlide = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Smoothly keeps the cursor beat in view, clear of the sticky info line. Not while playback runs: the sheet then
 * follows the playhead, and any other scrolling would end that (rule H7). When it stops, the sheet goes back to the
 * cursor (rule P1).
 */
function useKeepInView(
  sheet: RefObject<HTMLDivElement | null>,
  box: Rect | null,
  isPlaying: boolean,
) {
  useEffect(() => {
    const el = sheet.current;
    if (!el || !box || isPlaying) return;
    const top = scrollTarget(box, el);
    if (top !== null)
      el.scrollTo({ top, behavior: mayGlide() ? "smooth" : "instant" });
  }, [sheet, box, isPlaying]);
}

/**
 * Select on tap/click only: a touch scroll sends no click, and a press that travelled is a drag.
 * The sheet needs touch-manipulation: without it, phones hold each click back ~300 ms for double-tap zoom.
 */
function useTapSelect(
  api: RefObject<AlphaTabApi | null>,
  host: RefObject<HTMLDivElement | null>,
  ex: Exercise,
  onSelect: (c: Cursor) => void,
) {
  const press = useRef<Point | null>(null);
  return {
    onPointerDown: (e: PointerEvent) => {
      press.current = { x: e.clientX, y: e.clientY };
    },
    onClick: (e: MouseEvent) => {
      const start = press.current;
      press.current = null;
      const surface =
        host.current?.querySelector(".at-surface") ?? host.current;
      if (
        !api.current ||
        !surface ||
        !isTap(start, { x: e.clientX, y: e.clientY })
      )
        return;
      const rect = surface.getBoundingClientRect();
      const c = hitTest(api.current, ex, {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
      if (c) onSelect(c);
    },
  };
}

// --- parts -----------------------------------------------------------------------------------

const place = (r: Rect, grow = 0) => ({
  left: r.x - grow,
  top: r.y,
  width: r.w + grow * 2,
  height: r.h,
});

function BarMarkBox({ mark }: { mark: BarMark & Rect }) {
  const over = mark.kind === "over";
  return (
    <div
      className={clsx(
        "pointer-events-none absolute rounded-sm ring-2 ring-inset",
        over
          ? "bg-paper-danger-soft ring-paper-danger"
          : "bg-paper-warn-soft ring-paper-warn-ring",
      )}
      style={place(mark)}
    >
      <span
        className={clsx(
          "absolute left-1 text-xs font-semibold whitespace-nowrap",
          mark.voice === 1 ? "-bottom-9" : "-bottom-5",
          over ? "text-paper-danger" : "text-paper-warn",
        )}
      >
        {mark.label}
      </span>
    </div>
  );
}

/** Violet for the hands, teal for the feet voice. */
function CursorBox({ rect, voice }: { rect: Rect; voice: 0 | 1 }) {
  return (
    <div
      data-testid="cursor"
      className={clsx(
        "pointer-events-none absolute rounded-sm transition-all duration-75",
        voice === 0
          ? "border-t-3 border-brand bg-brand-selected"
          : "border-b-3 border-voice-feet bg-voice-feet-soft",
      )}
      style={place(rect, 4)}
    />
  );
}

function InfoLine({
  ex,
  measure,
  controls,
  onToggleControls,
}: {
  ex: Exercise;
  measure: number;
  controls: boolean;
  onToggleControls: () => void;
}) {
  const info = infoLine(ex, measure);
  return (
    <div
      className="sticky bottom-0 mt-auto flex cursor-default items-center justify-between gap-3 bg-linear-to-b from-transparent via-paper via-40% to-paper px-2 pt-1 pb-1.5 text-xs text-paper-fg-muted"
      onClick={(e) => e.stopPropagation()}
    >
      <span>
        {info.bar}
        {info.problem && (
          <span className="font-semibold text-paper-warn">
            {" "}
            · {info.problem}
          </span>
        )}
      </span>
      <button
        type="button"
        className="flex-none cursor-pointer rounded-xl bg-paper-subtle px-2.5 py-1 text-xs text-paper-fg-muted"
        aria-expanded={controls}
        onClick={onToggleControls}
      >
        {controls ? "Hide controls ▾" : "Show controls ▴"}
      </button>
    </div>
  );
}

// --- component -------------------------------------------------------------------------------

/** The rendered exercise: tap to select a beat, cursor highlight, bar marks and the info line. */
export function SheetSurface({
  ex,
  voices,
  cursor,
  onSelect,
  controls,
  onToggleControls,
  playback,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const api = useAlphaTab(host);
  // Shown as edited: feet merged only where the document merged them; feet rests shown in separate mode.
  const tex = useMemo(
    () =>
      toAlphaTex(normalize(ex), {
        mergeVoices: false,
        hideFeetRests: voices === "single",
      }),
    [ex, voices],
  );
  useEffect(() => api.current?.tex(tex), [api, tex]);
  const layout = useLayout(api, ex, cursor);
  const isPlaying = playback?.state === "playing";
  useKeepInView(sheet, layout.cursor, isPlaying);
  const tap = useTapSelect(api, host, ex, onSelect);

  return (
    <div
      ref={sheet}
      data-testid="sheet"
      className="relative flex min-h-36 flex-1 basis-0 cursor-pointer touch-manipulation flex-col overflow-auto overscroll-contain rounded-xl bg-paper px-2 pt-2 text-paper-fg"
      style={{
        minHeight:
          layout.minHeight &&
          `min(${layout.minHeight}px, 100% - ${ROOM_BESIDE_SHEET})`,
      }}
      {...tap}
    >
      <div className="relative">
        {/* Before the notation, so that the ink is on top of it. */}
        {layout.score && isPlaying && (
          <Playhead score={layout.score} position={playback.position} />
        )}
        <div ref={host} />
        {layout.marks.map((m) => (
          <BarMarkBox key={`${m.measure}-${m.voice}`} mark={m} />
        ))}
        {layout.cursor && (
          <CursorBox rect={layout.cursor} voice={cursor.voice} />
        )}
      </div>
      <InfoLine
        ex={ex}
        measure={cursor.measure}
        controls={controls}
        onToggleControls={onToggleControls}
      />
    </div>
  );
}
