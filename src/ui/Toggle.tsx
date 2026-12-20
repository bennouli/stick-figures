import { clsx } from 'clsx'
import type { ComponentProps } from 'react'
import { buttonBase, buttonVariant, type ButtonVariant } from './buttonStyles'

export interface ToggleProps extends Omit<ComponentProps<'button'>, 'aria-pressed'> {
  pressed: boolean
  onPressedChange?: (pressed: boolean) => void
  /** The look while not pressed. */
  variant?: ButtonVariant
}

/** A button that is on or off, announced through aria-pressed. Size comes from `className`. */
export function Toggle({ pressed, onPressedChange, variant = 'secondary', onClick, className, type = 'button', ...props }: ToggleProps) {
  return (
    <button
      type={type}
      aria-pressed={pressed}
      onClick={(e) => {
        onClick?.(e)
        onPressedChange?.(!pressed)
      }}
      className={clsx(buttonBase, 'rounded-2xl', buttonVariant(variant), 'aria-pressed:bg-accent aria-pressed:text-accent-fg', className)}
      {...props}
    />
  )
}
