import { useState } from 'react'
import { afterEntering, type CodeStep, codeStepAt, forgetCodeStep, type Purpose, rememberCodeStep, updateCodeStep } from './codeStep'
import type { SignedIn } from './account'

/**
 * The code step for one purpose, as the device remembered it when the page was drawn first, and what goes on
 * to the next step: it is remembered, too (rules P3 and A16). No step: no code is waited for. `entered` goes on
 * from a step whose code was entered, and brings none back that the device has forgotten meanwhile (rule A14).
 */
export function useCodeStep(purpose: Purpose): [step: CodeStep | undefined, go: (next: CodeStep | undefined) => void, entered: (at: CodeStep, came: SignedIn) => void] {
  const [step, setStep] = useState(() => codeStepAt(Date.now(), purpose))
  const go = (next: CodeStep | undefined) => {
    if (next) rememberCodeStep(next)
    else forgetCodeStep()
    setStep(next)
  }
  const entered = (at: CodeStep, came: SignedIn) => {
    const next = afterEntering(at, came)
    if (!next) return go(undefined)
    updateCodeStep(next)
    setStep(next)
  }
  return [step, go, entered]
}
