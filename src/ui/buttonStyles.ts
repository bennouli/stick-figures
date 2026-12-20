export type ButtonVariant = 'secondary' | 'raised' | 'primary' | 'danger' | 'danger-raised' | 'danger-solid'

const VARIANTS: Record<ButtonVariant, string> = {
  secondary: 'bg-surface text-fg active:bg-surface-raised',
  /** On a surface (in a modal or popover). */
  raised: 'bg-surface-raised text-fg',
  primary: 'bg-accent text-accent-fg',
  danger: 'bg-surface text-danger active:bg-surface-raised',
  'danger-raised': 'bg-surface-raised text-danger',
  'danger-solid': 'bg-danger text-danger-fg',
}

/**
 * States shared by every button. Size and spacing come from the caller.
 * touch-action: manipulation is the base-layer default, so callers can set touch-none.
 */
export const buttonBase = 'cursor-pointer disabled:cursor-default disabled:opacity-40'

export const buttonVariant = (variant: ButtonVariant) => VARIANTS[variant]
