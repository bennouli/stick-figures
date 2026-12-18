export type ButtonVariant = 'secondary' | 'primary' | 'danger' | 'danger-solid'

const VARIANTS: Record<ButtonVariant, string> = {
  secondary: 'bg-surface text-fg active:bg-surface-raised',
  primary: 'bg-accent text-accent-fg',
  danger: 'bg-surface text-danger active:bg-surface-raised',
  'danger-solid': 'bg-danger text-danger-fg',
}

/** States shared by every button. Size and spacing come from the caller. */
export const buttonBase = 'cursor-pointer touch-manipulation disabled:cursor-default disabled:opacity-40'

export const buttonVariant = (variant: ButtonVariant) => VARIANTS[variant]
