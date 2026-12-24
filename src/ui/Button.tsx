import { clsx } from "clsx";
import type { ComponentProps } from "react";
import { buttonBase, buttonVariant, type ButtonVariant } from "./buttonStyles";

export interface ButtonProps extends ComponentProps<"button"> {
  variant?: ButtonVariant;
}

/**
 * A text button. Pass size, padding and type classes through `className`;
 * the component sets only radius, colors and states, so nothing conflicts.
 */
export function Button({
  variant = "secondary",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={clsx(
        buttonBase,
        "rounded-xl",
        buttonVariant(variant),
        className,
      )}
      {...props}
    />
  );
}
