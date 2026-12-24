import { env } from 'cloudflare:workers'
import type { Hono } from 'hono'
import { vi } from 'vitest'
import { createApp } from '../app'
import { terminal } from './terminal'

/** Where the app is served in production. */
export const PRODUCTION = 'https://www.stickfigures.online'

/** Where `npm run dev` serves the app. */
export const DEV_SERVER = 'http://localhost:5173'

/** What .dev.vars adds on a developer's machine. A server given these is a local one. */
export const LOCAL = { AUTH_LOCAL_HOSTS: '127.0.0.1:*, localhost:*' }

export type Server = ReturnType<typeof server>
export type Browser = ReturnType<typeof browser>

/**
 * The server as it runs on Cloudflare, on the test runtime's bindings (a local D1 with the migrations applied,
 * a secret), changed as the test asks, and with a mailbox in place of the mail service. It does not count the sync
 * requests of a minute, which run by the real clock and which some tests make more of, unless a test gives it a
 * SYNC_LIMIT.
 *
 * A local server (`server(LOCAL)`) writes its codes to the terminal instead. Its terminal is caught, so that
 * `codeFor` can read them there.
 */
export function server(bindings: Partial<Cloudflare.Env> = {}) {
  const mailbox: EmailMessageBuilder[] = []
  const EMAIL: SendEmail = {
    async send(message) {
      if ('subject' in message) mailbox.push(message)
      return { messageId: `test-${mailbox.length}` }
    },
  }
  const bound = { ...env, EMAIL, SYNC_LIMIT: undefined, ...bindings }
  const app = createApp(bound)
  const written = bound.AUTH_LOCAL_HOSTS ? terminal() : () => []
  /** What the server last let an address know: the text of a mail, or a line on the terminal. */
  const lastWordTo = (email: string) =>
    mailbox.findLast((message) => message.to === email)?.text ?? written().findLast((line) => line.includes(email))

  return {
    /** A browser with the app open at `origin`. */
    browser: (origin: string = PRODUCTION, traits: Traits = {}) => browser(app, origin, traits),
    /** Every mail the server has sent so far. */
    mailbox: mailbox as readonly EmailMessageBuilder[],
    /** The last sign-in code sent to an address. A code goes out after the response, so this waits for it. */
    codeFor: (email: string) =>
      vi.waitFor(() => {
        const code = /(?<!\d)\d{6}(?!\d)/.exec(lastWordTo(email)?.replace(email, '') ?? '')?.[0]
        if (!code) throw new Error(`No six-digit code for ${email} yet`)
        return code
      }),
  }
}

/** What a test may want of a browser: how it identifies itself (nothing, unless told), and its network address (one of its own). */
interface Traits {
  agent?: string
  address?: string
}

let browsers = 0

/** The nth network address, each a different one: 198.18.0.0/15 is set aside for tests and holds 131,072. */
function networkAddress(n: number): string {
  if (n >= 2 ** 17) throw new Error('The tests have used up their network addresses')
  return `198.${18 + (n >> 16)}.${(n >> 8) & 255}.${n & 255}`
}

/**
 * One browser's side of the conversation: it names the host it talks to, keeps the cookies it is given for as
 * long as they say, says which page it posts from, and has a client address of its own, which is what the
 * rate limits count by.
 *
 * Requests to the account routes go through one of these. A bare `new Request(url)` has no Host header, which
 * every real request has and the session check reads.
 */
function browser(app: Hono, origin: string, { agent, address = networkAddress(++browsers) }: Traits) {
  /** By name, each cookie as the server set it (`name=value; attributes`), and the instant it runs out. */
  const cookies = new Map<string, { set: string; until: number }>()
  /** The cookies that have not run out. */
  const held = () => [...cookies.values()].filter(({ until }) => Date.now() < until).map(({ set }) => set)

  /** `page` is the page that makes the request, which a browser names as its origin. Null: none is named. */
  async function send(method: string, path: string, body?: unknown, page: string | null = method === 'POST' ? origin : null) {
    return sendText(method, path, JSON.stringify(body), page)
  }

  /**
   * The same with the body as it is sent, which need not be JSON. `bytes` is how long the request says its
   * body is. A browser says so for a text, truthfully. A body that is made while it is sent comes without:
   * no browser sends the app's requests so, a program can, and a program can also say what it likes.
   */
  async function sendText(
    method: string,
    path: string,
    body: string | ReadableStream<Uint8Array> | undefined,
    page: string | null,
    bytes = typeof body === 'string' ? new TextEncoder().encode(body).length : undefined,
  ) {
    const headers = new Headers({ host: new URL(origin).host, 'cf-connecting-ip': address })
    if (held().length > 0) headers.set('cookie', held().map((cookie) => cookie.split(';')[0]).join('; '))
    if (agent !== undefined) headers.set('user-agent', agent)
    if (page !== null) headers.set('origin', page)
    if (body !== undefined) headers.set('content-type', 'application/json')
    if (bytes !== undefined) headers.set('content-length', String(bytes))

    const response = await app.fetch(new Request(origin + path, { method, headers, body }))

    for (const cookie of response.headers.getSetCookie()) {
      const seconds = /;\s*max-age=(\d+)/i.exec(cookie)?.[1]
      // A `Max-Age` of 0 has run out at once: that is how a server takes a cookie back.
      cookies.set(cookie.slice(0, cookie.indexOf('=')), { set: cookie, until: seconds === undefined ? Infinity : Date.now() + Number(seconds) * 1000 })
    }
    return response
  }

  return {
    get: (path: string) => send('GET', path),
    /** A request with a cookie that was given to another browser, or by another host. */
    getWithCookie: (path: string, cookie: string) => app.fetch(new Request(origin + path, { headers: { host: new URL(origin).host, 'cf-connecting-ip': address, cookie } })),
    post: (path: string, body?: unknown) => send('POST', path, body),
    /** Any other request that a page of the app could make, by its method. */
    request: (method: string, path: string, body?: unknown) => send(method, path, body, origin),
    /** What the account page does first: asks for a sign-in code to be mailed to an address. */
    askForCode: (email: unknown) => send('POST', '/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' }),
    /** What it does next: enters the code, which signs this browser in if the code is the right one. */
    enterCode: (email: string, code: string) => send('POST', '/api/auth/sign-in/email-otp', { email, otp: code }),
    /** What the account page does to delete the account this browser is signed in to (rule A16). */
    deleteAccount: () => send('POST', '/api/auth/delete-user', {}),
    /**
     * A post that a page of another site makes. The browser sends its cookies for the server along. With null
     * for the page, a post that names no origin: no browser makes one, a program does.
     */
    postFrom: (page: string | null, path: string, body?: unknown) => send('POST', path, body, page),
    /** A post whose body is this text as it stands, said to be JSON whether it is or not. */
    postText: (path: string, text: string) => sendText('POST', path, text, origin),
    /** A post whose body is made while it is sent. `bytes` is how long the request says it will be, if it says. */
    postStream: (path: string, body: ReadableStream<Uint8Array>, bytes?: number) => sendText('POST', path, body, origin, bytes),
    /** A request that only reads, made by a page of another site. */
    readFrom: (page: string, method: 'GET' | 'HEAD' | 'OPTIONS', path: string) => send(method, path, undefined, page),
    /** The session cookie as the server set it, with its attributes, or undefined while signed out or once it has run out. */
    sessionCookie: () => held().find((cookie) => /^[^=]*session_token=/.test(cookie)),
    /** The account this browser is signed in to, as Better Auth's own session route says, or null if to none. */
    account: async () => {
      const answer = await send('GET', '/api/auth/get-session')
      return (await answer.json<{ user: { id: string; email: string } } | null>())?.user ?? null
    },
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
  const asked = await browser.askForCode(email)
  if (!asked.ok) throw new Error(`Asking for a code failed: ${asked.status} ${await asked.text()}`)
  const entered = await browser.enterCode(email, await on.codeFor(email))
  if (!entered.ok) throw new Error(`Entering the code failed: ${entered.status} ${await entered.text()}`)
  return browser
}
