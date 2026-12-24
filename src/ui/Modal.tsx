import { clsx } from "clsx";
import {
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useEscape } from "./useEscape";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  role?: "dialog" | "alertdialog";
  className?: string;
  children: ReactNode;
}

/** A centered dialog over a dimmed backdrop. Closes on a backdrop click and on Escape; scrolls when taller than the screen. */
export function Modal({ open, ...props }: ModalProps) {
  return open ? <OpenModal {...props} /> : null;
}

let openModals = 0;

/**
 * While a modal is open the app behind it is inert: no focus, no taps. The dialog takes the focus, unless a
 * child already has it through autoFocus, and gives it back on close.
 */
function useModalFocus() {
  const dialog = useRef<HTMLDivElement>(null);
  // Read while rendering, before a child's autoFocus moves it.
  const [opener] = useState(() => document.activeElement);
  useLayoutEffect(() => {
    const app = document.getElementById("root");
    openModals++;
    app?.toggleAttribute("inert", true);
    if (!dialog.current?.contains(document.activeElement))
      dialog.current?.focus();
    return () => {
      if (--openModals === 0) app?.toggleAttribute("inert", false);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [opener]);
  return dialog;
}

function OpenModal({
  onClose,
  title,
  role = "dialog",
  className,
  children,
}: Omit<ModalProps, "open">) {
  const titleId = useId();
  const dialog = useModalFocus();
  // A press that began inside, like selecting text, may end on the backdrop without closing.
  const pressedBackdrop = useRef(false);
  useEscape(true, onClose);
  return createPortal(
    <div
      data-testid="modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4"
      onPointerDown={(e) => {
        pressedBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialog}
        tabIndex={-1}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        className={clsx(
          "flex max-h-full w-full max-w-md flex-col gap-4 overflow-y-auto rounded-xl border border-border bg-surface p-5 shadow-2xl outline-none",
          className,
        )}
      >
        <h2 id={titleId} className="text-lg font-bold">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}
