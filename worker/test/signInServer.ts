import { vi } from 'vitest'
import type { Answer, SignInServer } from '../../src/test/signIn.contract'
import type { Server } from './server'

const MINUTE = 60 * 1000

/** What the Worker answered, as the sign-in contract suite reads it: the status, and the body as JSON. */
const answered = async (response: Response): Promise<Answer> => ({ status: response.status, body: await response.json() })

/**
 * The Worker as the sign-in contract suite sees it: every browser has a network address of its own, and a
 * code is read from the mail the server sent. Time passes on the test's clock, which the test file has to
 * have taken over (`vi.useFakeTimers`).
 */
export function signInServer(on: Server): SignInServer {
  return {
    browser() {
      const browser = on.browser()
      return { post: async (path, body) => answered(await browser.post(path, body)), get: async (path) => answered(await browser.get(path)) }
    },
    // A code goes out after the response. One that was never sent is waited for in vain, which fails soon enough.
    codeFor: (email) => on.codeFor(email),
    letMinutesPass: async (minutes) => {
      if (!vi.isFakeTimers()) throw new Error('Time can only pass on a clock that the test has taken over')
      vi.setSystemTime(Date.now() + minutes * MINUTE)
    },
  }
}
