import { PencilIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface Props {
  /** The item's note, if it has one. */
  note: string | undefined;
  /** Asks for another note; an empty one for none. */
  onChange: (note: string) => void;
}

/**
 * An item's note in its row: the note in its own box with a pen, or "Add note" when there is none.
 * Either turns it into a text field, which Enter or a tap elsewhere turns back.
 */
export function ItemNote({ note, onChange }: Props) {
  // Whether the field is open does not follow from the note: emptying it must not close it mid-typing.
  const [editing, setEditing] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  // Enter takes the field away from under the keyboard's focus: hand it to the button that opens it again.
  useEffect(() => {
    if (editing || !refocus.current) return;
    refocus.current = false;
    opener.current?.focus();
  }, [editing]);

  if (editing)
    return (
      <Textarea
        aria-label="Note"
        autoFocus
        value={note ?? ""}
        placeholder="Note for this exercise in this routine"
        className="mt-1"
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) =>
          e.currentTarget.setSelectionRange(
            e.currentTarget.value.length,
            e.currentTarget.value.length,
          )
        }
        onBlur={() => setEditing(false)}
        onKeyDown={(e) => {
          // A note is one short text, so Enter ends it. Not while an input method is still composing.
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing)
            return;
          e.preventDefault();
          refocus.current = true;
          setEditing(false);
        }}
      />
    );

  if (!note)
    return (
      <Button
        ref={opener}
        variant="secondary"
        className="mt-1"
        onClick={() => setEditing(true)}
      >
        Add note
        <PencilIcon data-icon="inline-end" className="opacity-60" />
      </Button>
    );

  return (
    <div className="relative mt-1 rounded-md bg-surface-raised py-2 pr-10 pl-3 text-sm text-fg-muted">
      <p className="line-clamp-3 break-words">{note}</p>
      <Button
        ref={opener}
        variant="ghost"
        size="icon-sm"
        aria-label="Edit note"
        className="absolute right-1 bottom-1"
        onClick={() => setEditing(true)}
      >
        <PencilIcon className="opacity-60" />
      </Button>
    </div>
  );
}
