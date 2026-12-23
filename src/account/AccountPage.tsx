import type { ReactNode } from 'react'
import { useConnected } from '../store/useRecords'
import { SignIn } from './SignIn'
import { WHAT_FOR } from './texts'

/** What the account page shows of a device that is connected to no account (rule P2). */
const notSignedIn = (
  <>
    <p>{WHAT_FOR}</p>
    <SignIn />
  </>
)

/** The account page (rules P1 to P6): what it shows follows from what the device remembers of its account, so it is the same without a network. */
export function AccountPage() {
  const connected = useConnected()
  let content: ReactNode = notSignedIn
  if (connected) content = <p className="font-semibold">{connected.email}</p>
  return (
    <div className="flex max-w-prose flex-col gap-6 page-pad">
      <h2 className="text-2xl font-bold">Account</h2>
      {content}
    </div>
  )
}
