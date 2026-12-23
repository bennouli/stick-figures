import { type ComponentProps, type ReactNode, type SubmitEvent, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useStoreMode } from '../store/useRecords'
import { type SignedIn, signIn } from './account'
import { afterEntering, askedFor, type CodeStep, codeStepAt, forgetCodeStep, isVoid, rememberCodeStep } from './codeStep'
import { accountRoutes } from './server'
import { codeSentTo, WHY, type Why } from './texts'
import { useRequest } from './useRequest'

/** The refusals that are about what the user entered. Any other says nothing about it (rule P6). */
const ABOUT_THE_FIELD: ReadonlySet<Why | undefined> = new Set<Why>(['invalid-address', 'wrong-code', 'void-code'])

/** What a code may be typed with that is no part of it: spaces, and dashes of every length (rule P3). */
const SEPARATORS = /[\s\p{Dash_Punctuation}]/gu
const isCode = (digits: string) => /^\d{6}$/.test(digits)

/** Asks for a code to be sent to an address. Gives the step that follows, when it was sent. */
async function requestCode(email: string) {
  const now = Date.now()
  const asked = await accountRoutes().askForCode(email)
  return asked.ok ? { ok: true as const, step: askedFor(email, now) } : asked
}

interface FormProps extends Pick<ComponentProps<typeof Input>, 'value' | 'type' | 'inputMode' | 'autoComplete' | 'autoFocus'> {
  label: string
  onType: (text: string) => void
  /** Why the last request brought nothing, if it did. */
  why: Why | undefined
  /** What the button says that sends the form. */
  send: string
  /** Whether the form can be sent as it is. */
  ready: boolean
  onSend: () => void
  /** What stands beside the button that sends the form. */
  children?: ReactNode
}

/** One field, what went wrong with it last, and the button that sends it: both steps of signing in look like this. */
function OneFieldForm({ label, onType, why, send, ready, onSend, children, ...input }: FormProps) {
  const id = useId()
  const submit = (event: SubmitEvent) => {
    event.preventDefault()
    if (ready) onSend()
  }
  return (
    // The server says whether an address is one: the browser's own words for it would be others.
    <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
      <Field>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <Input id={id} className="h-11 px-3 md:text-base" aria-invalid={ABOUT_THE_FIELD.has(why)} aria-describedby={why && `${id}-why`} onChange={(event) => onType(event.target.value)} {...input} />
        <FieldError id={`${id}-why`}>{why && WHY[why]}</FieldError>
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11 px-4" disabled={!ready}>
          {send}
        </Button>
        {children}
      </div>
    </form>
  )
}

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

interface EnterCodeProps {
  step: CodeStep
  /** The code was entered, and this came of it. */
  onEntered: (entered: SignedIn) => void
  /** A new code was sent, which begins the step anew. */
  onSent: (step: CodeStep) => void
  /** The user wants another address. */
  onOther: () => void
}

/** The second step: the six digits that were sent (rule P3). */
function EnterCode({ step, onEntered, onSent, onOther }: EnterCodeProps) {
  const [code, setCode] = useState('')
  const [again, setAgain] = useState(false)
  const { busy, why, made } = useRequest()
  const digits = code.replace(SEPARATORS, '')
  const over = isVoid(step)
  // To the third wrong try the server says no more than that it was wrong, and the code is void with it (rule A3).
  const said = over && (why === undefined || why === 'wrong-code') ? 'void-code' : why

  const enter = async () => onEntered(await made(signIn(step.email, digits)))
  const askAgain = async () => {
    const asked = await made(requestCode(step.email))
    if (!asked.ok) return
    setCode('')
    setAgain(true)
    onSent(asked.step)
  }
  return (
    <>
      <p role="status">{codeSentTo(step.email, again)}</p>
      <OneFieldForm
        label="Code"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        value={code}
        onType={setCode}
        why={said}
        send="Sign in"
        ready={!busy && !over && isCode(digits)}
        onSend={enter}
      >
        <Button variant="secondary" className="min-h-11 px-4" disabled={busy} onClick={askAgain}>
          Send a new code
        </Button>
        <Button variant="ghost" className="min-h-11 px-4" disabled={busy} onClick={onOther}>
          Use a different address
        </Button>
      </OneFieldForm>
    </>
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
  const [step, setStep] = useState(() => codeStepAt(Date.now()))
  const [changing, setChanging] = useState(false)
  // Kept here: the store that failed takes the form away, which would say it otherwise.
  const [leftOver, setLeftOver] = useState(false)
  const go = (next: CodeStep | undefined) => {
    if (next) rememberCodeStep(next)
    else forgetCodeStep()
    setStep(next)
  }
  const useAnother = () => {
    setChanging(true)
    go(undefined)
  }
  const entered = (at: CodeStep, came: SignedIn) => {
    setLeftOver(!came.ok && came.why === 'not-signed-out')
    go(afterEntering(at, came))
  }
  if (!stores) return <p role="alert">{WHY[leftOver ? 'not-signed-out' : 'not-available']}</p>
  return step ? <EnterCode step={step} onEntered={(came) => entered(step, came)} onSent={go} onOther={useAnother} /> : <AskForCode address={address} autoFocus={changing} onSent={go} />
}
