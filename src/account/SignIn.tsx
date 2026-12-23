import { useState } from 'react'
import { useStoreMode } from '../store/useRecords'
import { requestCode, type SignedIn } from './account'
import { afterEntering, type CodeStep } from './codeStep'
import { EnterCode } from './EnterCode'
import { OneFieldForm } from './OneFieldForm'
import { codeSentTo, WHY } from './texts'
import { useCodeStep } from './useCodeStep'
import { useRequest } from './useRequest'

/** The first step: the address that a code is sent to (rule P2). */
function AskForCode({ address, autoFocus, onSent }: { address: string; autoFocus: boolean; onSent: (step: CodeStep) => void }) {
  const [email, setEmail] = useState(address)
  const { busy, why, made } = useRequest()
  const ask = async () => {
    const asked = await made(requestCode(email.trim()))
    if (asked.ok) onSent(asked.step)
  }
  return (
    <OneFieldForm
      label="Email address"
      type="email"
      autoComplete="email"
      autoFocus={autoFocus}
      value={email}
      onType={setEmail}
      why={why}
      send="Send code"
      ready={!busy && email.trim() !== ''}
      onSend={ask}
    />
  )
}

/**
 * Signing in with a code (rules P2 and P3): the address first, and once a code was sent to it the code. The
 * second step is there again after a reload for as long as its code can be valid. `address` is filled in to
 * begin with.
 *
 * A device whose store runs from memory cannot remember an account. Signing in is not available on it, and
 * neither an address nor a code is asked for.
 */
export function SignIn({ address = '' }: { address?: string }) {
  const stores = useStoreMode() === 'stored'
  const [step, go] = useCodeStep('signing-in')
  const entering = useRequest()
  const [changing, setChanging] = useState(false)
  // Kept here: the store that failed takes the form away, which would say it otherwise.
  const [leftOver, setLeftOver] = useState(false)
  const useAnother = () => {
    setChanging(true)
    entering.settled()
    go(undefined)
  }
  const entered = (at: CodeStep, came: SignedIn) => {
    setLeftOver(!came.ok && came.why === 'not-signed-out')
    go(afterEntering(at, came))
  }
  if (!stores) return <p role="alert">{WHY[leftOver ? 'not-signed-out' : 'not-available']}</p>
  if (!step) return <AskForCode address={address} autoFocus={changing} onSent={go} />
  return <EnterCode step={step} says={codeSentTo} send="Sign in" request={entering} onEntered={(came) => entered(step, came)} onSent={go} leave="Use a different address" onLeave={useAnother} />
}
