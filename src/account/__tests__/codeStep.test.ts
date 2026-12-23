import { describe, expect, it } from 'vitest'
import { askedFor, codeStepAt, enteredWrong, forgetCodeStep, isVoid, rememberCodeStep } from '../codeStep'

// The step after asking for a code, as the device remembers it across a reload and a restart (rule P3).
// Every test starts with an empty localStorage (`src/test/setup.ts`).

const NOON = Date.UTC(2027, 1, 1, 12)
const MINUTE = 60 * 1000
const KEY = 'stick-figures.account.code-step'

describe('the code step that a device remembers', () => {
  it('P3: is there with its address for as long as the code is valid, which is 5 minutes', () => {
    rememberCodeStep(askedFor('anna@example.com', NOON))

    expect(codeStepAt(NOON)).toEqual({ email: 'anna@example.com', askedAt: NOON, wrong: 0 })
    expect(codeStepAt(NOON + 5 * MINUTE - 1)).toEqual({ email: 'anna@example.com', askedAt: NOON, wrong: 0 })
    expect(codeStepAt(NOON + 5 * MINUTE)).toBeUndefined()
  })

  it('P3: a device that was asked nothing has none', () => {
    expect(codeStepAt(NOON)).toBeUndefined()
  })

  it('P3: is gone once it is forgotten, as when the user signed in or wants another address', () => {
    rememberCodeStep(askedFor('anna@example.com', NOON))
    forgetCodeStep()
    expect(codeStepAt(NOON)).toBeUndefined()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('P3: a new code for another address takes the place of the step before', () => {
    rememberCodeStep(askedFor('anna@example.com', NOON))
    rememberCodeStep(askedFor('ben@example.com', NOON + MINUTE))
    expect(codeStepAt(NOON + 5 * MINUTE)).toEqual({ email: 'ben@example.com', askedAt: NOON + MINUTE, wrong: 0 })
  })

  it('P3: a step whose clock is ahead of the device’s is none: no code was asked for in the future', () => {
    rememberCodeStep(askedFor('anna@example.com', NOON + MINUTE))
    expect(codeStepAt(NOON)).toBeUndefined()
  })

  it('P3: what is stored and is no step of this app’s is none', () => {
    const notASteps = ['', 'nonsense', 'null', '[]', '{}', '{"email":"","askedAt":1,"wrong":0}', '{"email":"a@b.c","askedAt":"now","wrong":0}', '{"email":"a@b.c","askedAt":1,"wrong":-1}', '{"email":"a@b.c","askedAt":1,"wrong":1.5}', '{"email":7,"askedAt":1,"wrong":0}']
    for (const stored of notASteps) {
      localStorage.setItem(KEY, stored)
      expect(codeStepAt(2)).toBeUndefined()
    }
  })
})

describe('a code that was entered wrong', () => {
  it('A3: is void after 3 wrong tries, and the device remembers how many there were', () => {
    const asked = askedFor('anna@example.com', NOON)
    const tries = [asked, enteredWrong(asked), enteredWrong(enteredWrong(asked)), enteredWrong(enteredWrong(enteredWrong(asked)))]

    expect(tries.map(isVoid)).toEqual([false, false, false, true])

    rememberCodeStep(tries[3])
    expect(codeStepAt(NOON + MINUTE)).toEqual({ email: 'anna@example.com', askedAt: NOON, wrong: 3 })
  })

  it('A1: a new code starts with no wrong tries', () => {
    expect(isVoid(askedFor('anna@example.com', NOON + MINUTE))).toBe(false)
  })
})
