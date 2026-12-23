import { type Connected, holds } from '../store/device'
import { useConnected, useRecords } from '../store/useRecords'
import { removeFromDevice } from './account'
import { DeleteAccount } from './DeleteAccount'
import { LosingButton } from './LosingButton'
import { OtherAccountQuestion } from './OtherAccountQuestion'
import { SignIn } from './SignIn'
import { SignOut } from './SignOut'
import { neverSent, statusOf } from './status'
import { SyncStatus } from './SyncStatus'
import { removeWarning, SESSION_ENDED, WHAT_FOR } from './texts'

/** The device is connected to no account (rule P2). */
function NotSignedIn() {
  return (
    <>
      <p>{WHAT_FOR}</p>
      <SignIn />
    </>
  )
}

/** The device is signed in (rule P4). */
function SignedIn(connected: Connected) {
  const status = statusOf(useRecords())
  return (
    <>
      <p className="font-semibold break-words">{connected.email}</p>
      <SyncStatus {...status} />
      <SignOut neverSent={neverSent(status)} />
      <DeleteAccount key={connected.account} connected={connected} />
    </>
  )
}

/**
 * The device's session has ended (rule P5). While another account waits to take the device over, its question
 * takes the place of the form: it comes before anybody else signs in, and before the data is removed (rule A10).
 */
function SessionEnded({ email, session }: Connected) {
  const lost = neverSent(statusOf(useRecords()))
  return (
    <>
      <p>{SESSION_ENDED}</p>
      {typeof session === 'object' ? (
        <OtherAccountQuestion earlier={email} signingIn={session.waiting.email} neverSent={lost} />
      ) : (
        <>
          <SignIn address={email} />
          <LosingButton neverSent={lost} warning={removeWarning} anyway="Remove anyway" onPress={removeFromDevice}>
            Remove from this device
          </LosingButton>
        </>
      )}
    </>
  )
}

/** What the page shows follows from what the device remembers of its account, so it is the same without a network (rule A7). */
function Content({ connected }: { connected: Connected | undefined }) {
  if (!connected) return <NotSignedIn />
  return holds(connected.session) ? <SignedIn {...connected} /> : <SessionEnded {...connected} />
}

/** The account page (rules P1 to P6). */
export function AccountPage() {
  return (
    <div className="flex max-w-prose flex-col gap-6 page-pad">
      <h2 className="text-2xl font-bold">Account</h2>
      <Content connected={useConnected()} />
    </div>
  )
}
