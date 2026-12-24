import { clsx } from "clsx";
import { type ReactNode, useId, useRef } from "react";
import { MAX_BPM, MIN_BPM } from "../audio/metronome";
import { useMetronomeContext } from "../audio/MetronomeContext";
import { Button } from "../ui/Button";
import { buttonBase } from "../ui/buttonStyles";
import { IconButton } from "../ui/IconButton";
import { Toggle } from "../ui/Toggle";

const SUBDIVISIONS = [
  { value: 1, label: "♩", title: "Quarters" },
  { value: 2, label: "♫", title: "Eighths" },
  { value: 3, label: "3", title: "Triplets" },
  { value: 4, label: "♬", title: "Sixteenths" },
];

// Literal class names, so Tailwind finds them; the bar shows up to 8 beats per row.
const BEAT_COLUMNS = [
  "",
  "grid-cols-1",
  "grid-cols-2",
  "grid-cols-3",
  "grid-cols-4",
  "grid-cols-5",
  "grid-cols-6",
  "grid-cols-7",
  "grid-cols-8",
];

const range = "h-10 w-full accent-brand";

/** Look of a beat button: accent border when accented, dim when muted, filled while it sounds. */
function beatClass(level: number, active: boolean) {
  const fill = !active
    ? "bg-surface text-fg"
    : level > 0
      ? "bg-brand text-brand-fg"
      : "bg-surface-raised text-fg";
  return clsx(
    buttonBase,
    "flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border-3 text-2xl font-bold transition-colors duration-75",
    fill,
    level === 2 ? "border-brand" : "border-transparent",
    level === 0 && "opacity-35",
  );
}

/** Repeats an action while a button is held down, for fast BPM changes. */
function useRepeat(action: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stop = () => clearTimeout(timer.current);
  const start = () => {
    action();
    const loop = (delay: number) => {
      timer.current = setTimeout(() => {
        action();
        loop(Math.max(40, delay * 0.85));
      }, delay);
    };
    loop(400);
  };
  return {
    onPointerDown: start,
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
  };
}

export function Metronome() {
  return (
    <section className="grid h-full grid-cols-2 items-center gap-8 page-pad stacked:grid-cols-1 stacked:content-start">
      <TempoPanel />
      <BarPanel />
    </section>
  );
}

/** Tempo readout, slower/faster, tempo slider, tap and start. */
function TempoPanel() {
  const m = useMetronomeContext();
  const { bpm } = m.settings;
  const minus = useRepeat(() => m.nudgeBpm(-1));
  const plus = useRepeat(() => m.nudgeBpm(1));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <IconButton
          label="Slower"
          round
          className="size-20 touch-none text-4xl"
          {...minus}
        >
          −
        </IconButton>
        <output
          className="flex flex-col items-center text-center text-7xl leading-none font-bold tabular-nums md:text-8xl lg:text-9xl"
          aria-live="polite"
        >
          {bpm}
          <small className="text-base font-medium tracking-widest text-fg-muted">
            BPM
          </small>
        </output>
        <IconButton
          label="Faster"
          round
          className="size-20 touch-none text-4xl"
          {...plus}
        >
          +
        </IconButton>
      </div>
      <input
        type="range"
        min={MIN_BPM}
        max={MAX_BPM}
        value={bpm}
        onChange={(e) => m.setBpm(Number(e.target.value))}
        aria-label="Tempo"
        className={range}
      />
      <div className="grid grid-cols-3 gap-4">
        <Button className="h-20 text-2xl font-semibold" onPointerDown={m.tap}>
          Tap
        </Button>
        <Button
          variant={m.running ? "danger-solid" : "primary"}
          className="col-span-2 h-20 text-2xl font-semibold"
          onClick={m.toggle}
        >
          {m.running ? "Stop" : "Start"}
        </Button>
      </div>
    </div>
  );
}

/** Beats with their accents, beats per bar, subdivision and volumes. */
function BarPanel() {
  const m = useMetronomeContext();
  const { beats, subdivision, accents, volume, subdivisionVolume } = m.settings;

  return (
    <div className="flex flex-col gap-6">
      <div className={clsx("grid gap-3", BEAT_COLUMNS[Math.min(beats, 8)])}>
        {accents.map((level, i) => (
          <button
            type="button"
            key={i}
            className={beatClass(level, m.position?.beat === i)}
            onClick={() => m.cycleAccent(i)}
            aria-label={`Beat ${i + 1}: ${["muted", "normal", "accented"][level]}`}
          >
            {i + 1}
            {subdivision > 1 && (
              <span className="flex gap-1">
                {Array.from({ length: subdivision }, (_, s) => (
                  <i
                    key={s}
                    className={clsx(
                      "size-2 rounded-full bg-current",
                      m.position?.beat === i && m.position.sub === s
                        ? "opacity-100"
                        : "opacity-30",
                    )}
                  />
                ))}
              </span>
            )}
          </button>
        ))}
      </div>
      <p className="-mt-3 text-sm text-fg-muted">
        Tap a beat: accented → normal → muted
      </p>

      <div className="grid gap-5">
        <FieldGroup label="Beats per bar">
          <span className="flex items-center gap-4 text-fg">
            <IconButton
              label="Fewer beats"
              className="size-14 text-2xl"
              onClick={() => m.setBeats(beats - 1)}
            >
              −
            </IconButton>
            <b className="min-w-8 text-center text-3xl">{beats}</b>
            <IconButton
              label="More beats"
              className="size-14 text-2xl"
              onClick={() => m.setBeats(beats + 1)}
            >
              +
            </IconButton>
          </span>
        </FieldGroup>

        <FieldGroup label="Subdivision">
          <span className="grid grid-cols-4 gap-2">
            {SUBDIVISIONS.map((s) => (
              <Toggle
                key={s.value}
                title={s.title}
                pressed={subdivision === s.value}
                onClick={() => m.patch({ subdivision: s.value })}
                className="h-14 text-2xl"
              >
                {s.label}
              </Toggle>
            ))}
          </span>
        </FieldGroup>

        <Field label="Volume">
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => m.patch({ volume: Number(e.target.value) })}
            className={range}
          />
        </Field>

        <Field label="Subdivision volume">
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={subdivisionVolume}
            disabled={subdivision === 1}
            onChange={(e) =>
              m.patch({ subdivisionVolume: Number(e.target.value) })
            }
            className={range}
          />
        </Field>
      </div>
    </div>
  );
}

const fieldClass = "flex flex-col gap-2 text-sm text-fg-muted";

/** A caption for one input; tapping the caption focuses it. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className={fieldClass}>
      {label}
      {children}
    </label>
  );
}

/** A caption for a set of buttons. Not a <label>: that would label, and click, only the first button. */
function FieldGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className={fieldClass}>
      <span id={id}>{label}</span>
      {children}
    </div>
  );
}
