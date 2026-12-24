import { useState, type Dispatch, type ReactNode } from "react";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { Toggle } from "../ui/Toggle";
import type { Action, EditorState } from "./editorState";

const field =
  "rounded-lg border border-surface-raised bg-bg px-3 py-2.5 text-base text-fg";
const action = "min-h-11 px-4 py-2.5 font-semibold";

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex flex-col gap-0.5">
        {label}
        {hint && <small className="text-xs text-fg-muted">{hint}</small>}
      </span>
      {children}
    </div>
  );
}

function OnOff({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <Toggle
      pressed={on}
      aria-label={label}
      variant="raised"
      onPressedChange={onChange}
      className="min-h-11 min-w-18 px-4 py-2.5 font-semibold"
    >
      {on ? "On" : "Off"}
    </Toggle>
  );
}

const MIN_BPM = 20;
const MAX_BPM = 300;

/**
 * The start tempo as typed: the field keeps its own text, so it can be empty or hold a partial
 * number while typing. Only a tempo in range reaches the exercise; leaving the field shows it again,
 * and so does a change from elsewhere, like an undo.
 */
function TempoField({
  bpm,
  onChange,
}: {
  bpm: number;
  onChange: (bpm: number) => void;
}) {
  const [text, setText] = useState(String(bpm));
  const [shown, setShown] = useState(bpm);
  if (bpm !== shown) {
    setShown(bpm);
    if (Number(text) !== bpm) setText(String(bpm));
  }
  return (
    <input
      aria-label="Start tempo (BPM)"
      className={`${field} w-24`}
      type="number"
      inputMode="numeric"
      min={MIN_BPM}
      max={MAX_BPM}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (Number.isInteger(n) && n >= MIN_BPM && n <= MAX_BPM) onChange(n);
      }}
      onBlur={() => setText(String(bpm))}
    />
  );
}

interface SettingsProps {
  open: boolean;
  onClose: () => void;
  state: EditorState;
  dispatch: Dispatch<Action>;
}

/** Title, time signature, tempo and the editor's two remembered settings. */
export function SettingsModal({
  open,
  onClose,
  state,
  dispatch,
}: SettingsProps) {
  const { title, timeSignature: ts, tempo } = state.ex;
  const step = "min-h-11 min-w-11 px-3 py-2 font-semibold";
  return (
    <Modal open={open} onClose={onClose} title="Exercise settings">
      <label className="flex flex-col gap-1 text-xs text-fg-muted">
        Title
        <input
          className={`${field} font-semibold`}
          value={title}
          onChange={(e) => dispatch({ type: "title", title: e.target.value })}
        />
      </label>
      <Row label="Time signature">
        <span className="flex items-center gap-1.5">
          <Button
            variant="raised"
            aria-label="Fewer beats"
            className={step}
            onClick={() => dispatch({ type: "beats", delta: -1 })}
          >
            −
          </Button>
          <b className="min-w-12 text-center text-lg">
            {ts.beats}/{ts.unit}
          </b>
          <Button
            variant="raised"
            aria-label="More beats"
            className={step}
            onClick={() => dispatch({ type: "beats", delta: 1 })}
          >
            +
          </Button>
          <Button
            variant="raised"
            aria-label={`Switch to /${ts.unit === 4 ? 8 : 4}`}
            className={step}
            onClick={() => dispatch({ type: "unit" })}
          >
            /{ts.unit === 4 ? 8 : 4}
          </Button>
        </span>
      </Row>
      <Row label="Start tempo (BPM)">
        <TempoField
          bpm={tempo.start}
          onChange={(bpm) => dispatch({ type: "tempo", bpm })}
        />
      </Row>
      <Row
        label="Autofill rests"
        hint="Keep every bar full: new notes overwrite rests, gaps become rests."
      >
        <OnOff
          label="Autofill rests"
          on={state.autofill}
          onChange={(on) => dispatch({ type: "autofill", on })}
        />
      </Row>
      <Row
        label="Separate hand and feet voices"
        hint="Kick and pedal in their own voice, stems down, with their own rests."
      >
        <OnOff
          label="Separate hand and feet voices"
          on={state.voices === "separate"}
          onChange={(on) =>
            dispatch({ type: "voices", mode: on ? "separate" : "single" })
          }
        />
      </Row>
      <div className="flex justify-end gap-2">
        <Button variant="primary" className={action} onClick={onClose}>
          Done
        </Button>
      </div>
    </Modal>
  );
}

interface ConfirmProps {
  open: boolean;
  title: string;
  onCancel: () => void;
  onDiscard: () => void;
}

/** Asked before leaving with unsaved changes. Cancel has the focus, so Enter keeps the work. */
export function ConfirmDiscard({
  open,
  title,
  onCancel,
  onDiscard,
}: ConfirmProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title="Discard unsaved changes?"
      role="alertdialog"
    >
      <p className="text-fg-muted">
        You have changes to “{title}” that aren't saved.
      </p>
      <div className="flex justify-end gap-2">
        <Button
          autoFocus
          variant="raised"
          className={action}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button variant="danger-raised" className={action} onClick={onDiscard}>
          Discard
        </Button>
      </div>
    </Modal>
  );
}
