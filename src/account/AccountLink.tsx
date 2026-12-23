import { clsx } from 'clsx'
import { CircleUserRoundIcon } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { ACCOUNT_PATH } from './paths'

/** The header's way to the account page (rule P1). It looks the same whether or not anybody is signed in: nothing but the account page says how sync is doing (rule Y14). */
export function AccountLink() {
  const current = useLocation().pathname === ACCOUNT_PATH
  return (
    <Link
      to={ACCOUNT_PATH}
      aria-label="Account"
      title="Account"
      aria-current={current ? 'page' : undefined}
      className={clsx('flex min-h-11 min-w-11 items-center justify-center transition-colors hover:text-fg', current ? 'text-fg' : 'text-fg-muted')}
    >
      <CircleUserRoundIcon className="size-7" aria-hidden />
    </Link>
  )
}
