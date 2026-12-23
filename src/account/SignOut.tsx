import { FieldError } from '@/components/ui/field'
import { signOut } from './account'
import { LosingButton } from './LosingButton'
import type { Unanswered } from './server'
import { type NotRemoved, notSignedOut, SIGN_OUT_NEEDS_NETWORK, signOutWarning } from './texts'
import { useOnline } from './useOnline'
import { useRequest } from './useRequest'

/**
 * Signing out, which only the server can do (rules A12 to A14): without a network the button is disabled and
 * a line says why. `neverSent` is how many changes would be lost.
 */
export function SignOut({ neverSent }: { neverSent: number }) {
  const online = useOnline()
  const { busy, why, made } = useRequest<Unanswered | NotRemoved>()
  return (
    <div className="flex flex-col gap-2">
      <LosingButton neverSent={neverSent} warning={signOutWarning} anyway="Sign out anyway" disabled={busy || !online} onPress={(told) => made(signOut(told))}>
        Sign out
      </LosingButton>
      {online ? <FieldError>{why && notSignedOut(why)}</FieldError> : <p className="text-sm text-fg-muted">{SIGN_OUT_NEEDS_NETWORK}</p>}
    </div>
  )
}
