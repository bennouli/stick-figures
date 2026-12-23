import { env } from 'cloudflare:workers'
import type { Hono } from 'hono'
import { vi } from 'vitest'
import { createApp } from '../app'

/** Where the app is served in production. */
export const PRODUCTION = 'https://www.stickfigures.online'

export type Server = ReturnType<typeof server>
export type Browser = ReturnType<typeof browser>

/**
 * The server as it runs on Cloudflare, on the test runtime's bindings (a local D1 with the migrations applied,
 * a secret), changed as the test asks, and with a mailbox in place of the mail service.
 */
export function server(bindings: Partial<Cloudflare.Env> = {}) {
  const mailbox: EmailMessageBuilder[] = []
  const EMAIL: SendEmail = {
    async send(message) {
      if ('subject' in message) mailbox.push(message)
      return { messageId: `test-${mailbox.length}` }
    },
  }
  const app = createApp({ ...env, EMAIL, ...bindings })

  return {
    /** A browser with the app open at `origin`. */
    browser: (origin: string = PRODUCTION) => browser(app, origin),
    /** Every mail the server has sent so far. */
    mailbox: mailbox as readonly EmailMessageBuilder[],
    /** The sign-in code in the last mail to an address. Mail goes out after the response, so this waits for it. */
    codeFor: (email: string) =>
      vi.waitFor(() => {
        const text = mailbox.findLast((message) => message.to === email)?.text
        const code = text && /\b\d{6}\b/.exec(text)?.[0]
        if (!code) throw new Error(`No mail with a six-digit code to ${email} yet`)
        return code
      }),
  }
}

let browsers = 0

/**
 * One browser's side of the conversation: it names the host it talks to, keeps the cookies it is given, says
 * which page it posts from, and has a client address of its own, which is what the rate limits count by.
 *
 * Requests to the account routes go through one of these. A bare `new Request(url)` has no Host header, which
 * every real request has and the session check reads.
 */
function browser(app: Hono, origin: string) {
  const address = `203.0.113.${++browsers}`
  /** By name, each cookie as the server set it: `name=value; attributes`. */
  const cookies = new Map<string, string>()

  async function send(method: 'GET' | 'POST', path: string, body?: unknown, page = origin): Promise<Response> {
    const headers = new Headers({ host: new URL(origin).host, 'cf-connecting-ip': address })
    if (cookies.size > 0) headers.set('cookie', [...cookies.values()].map((cookie) => cookie.split(';')[0]).join('; '))
    if (method === 'POST') headers.set('origin', page)
    if (body !== undefined) headers.set('content-type', 'application/json')

    const response = await app.fetch(new Request(origin + path, { method, headers, body: JSON.stringify(body) }))

    for (const cookie of response.headers.getSetCookie()) {
      const name = cookie.slice(0, cookie.indexOf('='))
      if (/;\s*max-age=0/i.test(cookie)) cookies.delete(name)
      else cookies.set(name, cookie)
    }
    return response
  }

  return {
    get: (path: string) => send('GET', path),
    post: (path: string, body?: unknown) => send('POST', path, body),
    /** A post that a page of another site makes. The browser sends its cookies for the server along. */
    postFrom: (page: string, path: string, body?: unknown) => send('POST', path, body, page),
    /** The session cookie as the server set it, with its attributes, or undefined while signed out. */
    sessionCookie: () => [...cookies.values()].find((cookie) => /^[^=]*session_token=/.test(cookie)),
  }
}

let addresses = 0

/** An email address no other test has used. */
export function newAddress(): string {
  return `drummer-${++addresses}@example.com`
}

/**
 * A browser signed in to an account, the way the app does it: ask for a code, read the mail, enter the code.
 * This is how any test gets a signed-in user. Without an address, the account is a new one.
 */
export async function signIn(on: Server, email: string = newAddress(), origin?: string): Promise<Browser> {
  const browser = on.browser(origin)
  const asked = await browser.post('/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' })
  if (!asked.ok) throw new Error(`Asking for a code failed: ${asked.status} ${await asked.text()}`)
  const entered = await browser.post('/api/auth/sign-in/email-otp', { email, otp: await on.codeFor(email) })
  if (!entered.ok) throw new Error(`Entering the code failed: ${entered.status} ${await entered.text()}`)
  return browser
}
