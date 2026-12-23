import { describe, expect, it } from 'vitest'
import { afterEntering, askedFor, codeStepAt, enteredWrong, forgetCodeStep, forgetExpiredCodeStep, isVoid, rememberCodeStep } from '../codeStep'
import type { Entered } from '../server'

// The step after asking for a code, as the device remembers it across a reload and a restart (rule P3).
// Every test starts with an empty localStorage (`src/test/setup.ts`).

const NOON = Date.UTC(2027, 1, 1, 12)
const MINUTE = 60 * 1000
const KEY = 'stick-figures.account.code-step'
/** What the device has stored of a code step. null: nothing, so no address either. */
const stored = () => localStorage.getItem(KEY)

describe('the code step that a device remembers', () => {
  it('P3: is there with its address for as long as the code is valid, which is 5 minutes', () => {
    rememberCodeStep(askedFor('anna@example.com', NOON))

    expect(codeStepAt(NOON, 'signing-in')).toEqual({ email: 'anna@example.com', askedAt: NOON, wrong: 0 })
    expect(codeStepAt(NOON + 5 * MINUTE - 1, 'signing-in')).toEqual({ email: 'anna@example.com', askedAt: NOON, wrong: 0 })
    expect(codeStepAt(NOON + 5 * MINUTE, 'signing-in')).toBeUndefined()
  })

  it('P3: is removed from the device, with its address, when it is read after its code has expired', () => {
    rememberCodeStep(askedFor('anna@example.com', NOON))
    codeStepAt(NOON + 5 * MINUTE - 1, 'signing-in')
    expect(stored()).toContain('anna@example.com')

    codeStepAt(NOON + 5 * MINUTE, 'signing-in')
    expect(stored()).toBeNull()
  })

  it('P3: is removed whoever reads it once its code has expired, also when its code was for something else', () => {
    rememberCodeStep(askedFor('anna@example.com', NOON, { account: 'anna', told: 0 }))
    codeStepAt(NOON + 5 * MINUTE, 'signing-in')
    expect(stored()).toBeNull()
  })

  it('P3: is removed by an app that starts after its code has expired, and stays when the app starts before', () => {
    rememberCodeStep(askedFor('anna@example.com', NOON))
    forgetExpiredCodeStep(NOON + 5 * MINUTE - 1)
    expect(codeStepAt(NOON + 5 * MINUTE - 1, 'signing-in')).toEqual({ email: 'anna@example.com', askedAt: NOON, wrong: 0 })

    forgetExpiredCodeStep(NOON + 5 * MINUTE)
    expect(stored()).toBeNull()
  })

  it('P3: a device that was asked nothing has none', () => {
    expect(codeStepAt(NOON, 'signing-in')).toBeUndefined()
  })

  it('P3: is gone once it is forgotten, as when the user signed in or wants another address', () => {
    rememberCodeStep(askedFor('anna@example.com', NOON))
    forgetCodeStep()
    expect(codeStepAt(NOON, 'signing-in')).toBeUndefined()
    expect(stored()).toBeNull()
  })

  it('P3: a new code for another address takes the place of the step before', () => {
    rememberCodeStep(askedFor('anna@example.com', NOON))
    rememberCodeStep(askedFor('ben@example.com', NOON + MINUTE))
    expect(codeStepAt(NOON + 5 * MINUTE, 'signing-in')).toEqual({ email: 'ben@example.com', askedAt: NOON + MINUTE, wrong: 0 })
  })

  it('P3: a step whose clock is ahead of the device’s is none, and does not stay: no code was asked for in the future', () => {
    rememberCodeStep(askedFor('anna@example.com', NOON + MINUTE))
    expect(codeStepAt(NOON, 'signing-in')).toBeUndefined()
    expect(stored()).toBeNull()
  })

  it('P3: what is stored and is no step of this app’s is none, and does not stay', () => {
    const notASteps = ['', 'nonsense', 'null', '[]', '{}', '{"email":"","askedAt":1,"wrong":0}', '{"email":"a@b.c","askedAt":"now","wrong":0}', '{"email":"a@b.c","askedAt":1,"wrong":-1}', '{"email":"a@b.c","askedAt":1,"wrong":1.5}', '{"email":7,"askedAt":1,"wrong":0}']
    for (const text of notASteps) {
      localStorage.setItem(KEY, text)
      expect(codeStepAt(2, 'signing-in')).toBeUndefined()
      expect(stored()).toBeNull()
    }
  })
})

describe('the code step before deleting the account', () => {
  it('A16: is remembered like that of signing in, and is not taken for it: neither is there for the other', () => {
    rememberCodeStep(askedFor('anna@example.com', NOON, { account: 'anna', told: 0 }))
    expect(codeStepAt(NOON + 5 * MINUTE - 1, 'deleting')).toEqual({ email: 'anna@example.com', askedAt: NOON, wrong: 0, deleting: { account: 'anna', told: 0 } })
    expect(codeStepAt(NOON, 'signing-in')).toBeUndefined()
    // Whoever looked for the other one has left it where it is.
    expect(codeStepAt(NOON, 'deleting')).toBeDefined()
    expect(codeStepAt(NOON + 5 * MINUTE, 'deleting')).toBeUndefined()

    rememberCodeStep(askedFor('anna@example.com', NOON))
    expect(codeStepAt(NOON, 'deleting')).toBeUndefined()
    expect(codeStepAt(NOON, 'signing-in')).toBeDefined()
  })

  it('A16: stays that step when the code was entered wrong, and still knows which account it is for and how many swaps the user was told of', () => {
    const left = afterEntering(askedFor('anna@example.com', NOON, { account: 'anna', told: 2 }), { ok: false, why: 'wrong-code' })
    expect(left).toEqual({ email: 'anna@example.com', askedAt: NOON, wrong: 1, deleting: { account: 'anna', told: 2 } })
  })

  it.each(['yes', {}, { account: 'anna' }, { account: '', told: 0 }, { account: 'anna', told: -1 }])('A16: one that does not say for which account it is and how many swaps the user was told of is none: %j', (deleting) => {
    for (const purpose of ['deleting', 'signing-in'] as const) {
      localStorage.setItem(KEY, JSON.stringify({ email: 'anna@example.com', askedAt: NOON, wrong: 0, deleting }))
      expect(codeStepAt(NOON, purpose)).toBeUndefined()
      expect(stored()).toBeNull()
    }
  })
})

describe('a code that was entered wrong', () => {
  it('A3: is void after 3 wrong tries, and the device remembers how many there were', () => {
    const asked = askedFor('anna@example.com', NOON)
    const tries = [asked, enteredWrong(asked), enteredWrong(enteredWrong(asked)), enteredWrong(enteredWrong(enteredWrong(asked)))]

    expect(tries.map(isVoid)).toEqual([false, false, false, true])

    rememberCodeStep(tries[3])
    expect(codeStepAt(NOON + MINUTE, 'signing-in')).toEqual({ email: 'anna@example.com', askedAt: NOON, wrong: 3 })
  })

  it('A1: a new code starts with no wrong tries', () => {
    expect(isVoid(askedFor('anna@example.com', NOON + MINUTE))).toBe(false)
  })
})

describe('what is left of the step once its code was entered', () => {
  const step = askedFor('anna@example.com', NOON)
  const refused = (why: Extract<Entered, { ok: false }>['why']): Entered => ({ ok: false, why })

  it('P3: nothing, when the code signed in', () => {
    expect(afterEntering(step, { ok: true, account: { id: 'anna', email: 'anna@example.com' } })).toBeUndefined()
  })

  it('A3: a wrong try more, when it was wrong', () => {
    expect(afterEntering(step, refused('wrong-code'))).toEqual({ ...step, wrong: 1 })
  })

  it('A3: a void code, when the server says that it is void, however few wrong tries the device has counted', () => {
    const after = afterEntering(step, refused('void-code'))
    expect(after).toMatchObject({ email: 'anna@example.com', askedAt: NOON })
    expect(after && isVoid(after)).toBe(true)
  })

  it.each(['no-answer', 'not-available', 'too-many'] as const)('A3: the step as it was, when the code was not judged: %s', (why) => {
    expect(afterEntering(step, refused(why))).toEqual(step)
  })
})
