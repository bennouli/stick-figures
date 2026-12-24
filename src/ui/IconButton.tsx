import { clsx } from "clsx";
import type { ComponentProps } from "react";
import { buttonBase, buttonVariant, type ButtonVariant } from "./buttonStyles";

export interface IconButtonProps extends Omit<
  ComponentProps<"button">,
  "aria-label" | "title"
> {
  /** Accessible name and tooltip; the glyph inside is decoration. */
  label: string;
  variant?: ButtonVariant;
  round?: boolean;
}

/** A button showing only a glyph or icon, centered. Size comes from `className`. */
export function IconButton({
  label,
  variant = "secondary",
  round,
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={clsx(
        buttonBase,
        buttonVariant(variant),
        "inline-flex items-center justify-center",
        round ? "rounded-full" : "rounded-xl",
        className,
      )}
      {...props}
    />
  );
}
