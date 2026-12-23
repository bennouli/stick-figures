import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { requestCode, type SignedIn, signIn } from './account'
import { type CodeStep, isVoid } from './codeStep'
import { OneFieldForm } from './OneFieldForm'
import type { Why } from './texts'
import type { useRequest } from './useRequest'

/** What a code may be typed with that is no part of it: spaces, and dashes of every length (rule P3). */
const SEPARATORS = /[\s\p{Dash_Punctuation}]/gu
const isCode = (digits: string) => /^\d{6}$/.test(digits)

interface Props {
  step: CodeStep
  /** What stands above the field: where the code went, and what it is for. `again`: a new one was sent since. */
  says: (address: string, again: boolean) => string
  /** What the button says that enters the code. */
  send: string
  /** Entering the code deletes something. */
  destructive?: boolean
  /** The requests of whoever shows this step: it knows by them that a code is being checked or sent. */
  request: Pick<ReturnType<typeof useRequest<Why>>, 'busy' | 'why' | 'made'>
  /** The code was entered, and this came of it. */
  onEntered: (entered: SignedIn) => void
  /** A new code was sent, which begins the step anew. */
  onSent: (step: CodeStep) => void
  /** What the button says that leaves the step. */
  leave: string
  onLeave: () => void
}

/** The step after a code was sent: its six digits (rules P3 and A16). */
export function EnterCode({ step, says, send, destructive, request, onEntered, onSent, leave, onLeave }: Props) {
  const [code, setCode] = useState('')
  const [again, setAgain] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const { busy, why, made } = request
  const digits = code.replace(SEPARATORS, '')
  const over = isVoid(step)
  // To the third wrong try the server says no more than that it was wrong, and the code is void with it (rule A3).
  const said = over && (why === undefined || why === 'wrong-code') ? 'void-code' : why

  const enter = async () => onEntered(await made(signIn(step.email, digits)))
  const askAgain = async () => {
    const asked = await made(requestCode(step.email, step.deleting))
    // The button had it, and lost it while it was disabled.
    field.current?.focus()
    if (!asked.ok) return
    setCode('')
    setAgain(true)
    onSent(asked.step)
  }
  return (
    <>
      <p role="status" className="break-words">
        {says(step.email, again)}
      </p>
      <OneFieldForm
        label="Code"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        ref={field}
        value={code}
        onType={setCode}
        why={said}
        send={send}
        destructive={destructive}
        ready={!busy && !over && isCode(digits)}
        onSend={enter}
      >
        <Button variant="secondary" className="min-h-11 px-4" disabled={busy} onClick={askAgain}>
          Send a new code
        </Button>
        <Button variant="ghost" className="min-h-11 px-4" disabled={busy} onClick={onLeave}>
          {leave}
        </Button>
      </OneFieldForm>
    </>
  )
}
