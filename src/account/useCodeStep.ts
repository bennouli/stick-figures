import { useState } from 'react'
import { type CodeStep, codeStepAt, forgetCodeStep, type Purpose, rememberCodeStep } from './codeStep'

/**
 * The code step for one purpose, as the device remembered it when the page was drawn first, and what goes on
 * to the next step: it is remembered, too (rules P3 and A16). No step: no code is waited for.
 */
export function useCodeStep(purpose: Purpose): [step: CodeStep | undefined, go: (next: CodeStep | undefined) => void] {
  const [step, setStep] = useState(() => codeStepAt(Date.now(), purpose))
  const go = (next: CodeStep | undefined) => {
    if (next) rememberCodeStep(next)
    else forgetCodeStep()
    setStep(next)
  }
  return [step, go]
}
