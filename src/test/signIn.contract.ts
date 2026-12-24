import { describe, expect, it } from 'vitest'

/**
 * What the server answers to the requests of the account page, whoever plays the server: the Worker with
 * Better Auth in it, or the stand-in that the app's tests sign in against. Each of them runs this one suite,
 * so the stand-in cannot drift from the server it stands for. It is the table of every answer the app
 * reads: the status, and of the body what the app tells an answer by.
 *
 * Two test projects import this module: the Worker's (no DOM) and the app's (no Workers runtime). It is
 * plain TypeScript on Vitest, and speaks to a server as a browser does: a path, a body, an answer.
 */

/** What a request was answered with: the status, and the body read as JSON. */
export interface Answer {
  status: number
  body: unknown
}

/**
 * One browser's side of the conversation: it keeps the session cookie it is given and sends it along, and
 * it has a network address of its own, which is what the limits on asking and entering count by.
 */
export interface Browser {
  post(path: string, body?: unknown): Promise<Answer>
  get(path: string): Promise<Answer>
}

/** A server with sign-in, as this suite needs it. */
export interface SignInServer {
  /** A browser that nobody is signed in on. */
  browser(): Browser
  /** The sign-in code that the server last sent to an address. It fails if none was sent. */
  codeFor(email: string): Promise<string>
  /** Lets so many minutes pass on the server's clock. */
  letMinutesPass(minutes: number): Promise<void>
}

/** The routes of the account page, and the sync route that a session opens. This is the one place that spells them. */
export const ROUTES = {
  askForCode: '/api/auth/email-otp/send-verification-otp',
  enterCode: '/api/auth/sign-in/email-otp',
  signOut: '/api/auth/sign-out',
  deleteAccount: '/api/auth/delete-user',
  session: '/api/auth/get-session',
  sync: '/api/sync',
}

let addresses = 0
/** An email address that no other test of the suite has used. */
export const newAddress = () => `player-${++addresses}@contract.example`

/** An email address of so many characters that no other test of the suite has used. No part of its domain is longer than the 63 characters it may have. */
const addressOf = (length: number) => {
  const [local, end] = [`player-${++addresses}@`, '.example']
  return local + 'a'.repeat(length - local.length - end.length).replace(/(.{63})./g, '$1.') + end
}

/** What the account page does first: it asks for a sign-in code to be sent to an address. */
export const askForCode = (browser: Browser, email: unknown) => browser.post(ROUTES.askForCode, { email, type: 'sign-in' })
/** What it does next: it enters the code. */
export const enterCode = (browser: Browser, email: string, code: string) => browser.post(ROUTES.enterCode, { email, otp: code })
export const signOut = (browser: Browser) => browser.post(ROUTES.signOut, {})
/** Asks for the account that the browser is signed in to to be deleted. */
export const deleteAccount = (browser: Browser) => browser.post(ROUTES.deleteAccount, {})
/** Who the server says is signed in on a browser: the account's id and address, or null. It fails if the server does not say. */
export async function sessionOf(browser: Browser): Promise<{ id: string; email: string } | null> {
  const { status, body } = await browser.get(ROUTES.session)
  if (status !== 200) throw new Error(`The session route answered ${status}`)
  const user = (body as { user?: { id?: unknown; email?: unknown } } | null)?.user
  return typeof user?.id === 'string' && typeof user.email === 'string' ? { id: user.id, email: user.email } : null
}
/** A pull of everything an account holds, as a device that is connected to it asks for it. */
export const pullOf = (browser: Browser, account: string) => browser.get(`${ROUTES.sync}?${new URLSearchParams({ account })}`)

/** A code that is not the one given. */
const another = (code: string) => (code === '000000' ? '000001' : '000000')

/** A browser that is signed in to the account of an address, the way the app does it, and that account. It fails if the server refuses. */
export async function signedIn(server: SignInServer, email: string = newAddress()) {
  const browser = server.browser()
  const asked = await askForCode(browser, email)
  if (asked.status !== 200) throw new Error(`Asking for a code was answered ${asked.status}: ${JSON.stringify(asked.body)}`)
  const entered = await enterCode(browser, email, await server.codeFor(email))
  if (entered.status !== 200) throw new Error(`Entering the code was answered ${entered.status}: ${JSON.stringify(entered.body)}`)
  const account = await sessionOf(browser)
  if (!account) throw new Error('The browser is not signed in after entering the code')
  return { browser, account, email }
}

/** The answers of the library that the server signs in with, as the app tells them apart: by status and by `code`. */
const NO_ADDRESS = { status: 400, body: { code: 'INVALID_EMAIL' } }
const WRONG_CODE = { status: 400, body: { code: 'INVALID_OTP' } }
const VOID_CODE = { status: 403, body: { code: 'TOO_MANY_ATTEMPTS' } }
const EXPIRED_CODE = { status: 400, body: { code: 'OTP_EXPIRED' } }
const OLD_SESSION = { status: 400, body: { code: 'SESSION_EXPIRED' } }
const NO_SESSION = { status: 401, body: { code: 'UNAUTHORIZED' } }
const OK = { status: 200, body: { success: true } }

/** The answer over a limit: 429, and a body that names neither a `code` of the library nor an `error` of the Worker. */
function expectTooMany(answer: Answer) {
  expect(answer.status).toBe(429)
  expect(answer.body).toEqual({ message: expect.any(String) })
}

/**
 * The suite. `connect` gives a server with sign-in set up, on which nobody has an account; `notSetUp` gives
 * one whose sign-in is not set up (rule S3).
 */
export function signInContract(connect: () => SignInServer | Promise<SignInServer>, notSetUp: () => SignInServer | Promise<SignInServer>): void {
  describe('asking for a code', () => {
    it('A1: is answered 200 with success, the same for an address that has an account and for one that has none', async () => {
      const server = await connect()
      const { email } = await signedIn(server)

      const answers = [await askForCode(server.browser(), email), await askForCode(server.browser(), newAddress())]

      expect(answers).toEqual([OK, OK])
    })

    it('A1: for what is no email address is answered 400 with the code INVALID_EMAIL', async () => {
      const server = await connect()
      for (const email of ['nonsense', 'anna@', '']) expect(await askForCode(server.browser(), email)).toMatchObject(NO_ADDRESS)
    })

    it('A4: what is no email address is answered 400 with INVALID_EMAIL whoever asks and however often: only the limit per network address counts it', async () => {
      const server = await connect()
      for (let asked = 0; asked < 6; asked++) expect(await askForCode(server.browser(), 'nonsense')).toMatchObject(NO_ADDRESS)

      const browser = server.browser()
      for (let asked = 0; asked < 5; asked++) expect(await askForCode(browser, 'nonsense')).toMatchObject(NO_ADDRESS)
      expectTooMany(await askForCode(browser, 'nonsense'))
    })

    it('A20: an address of 254 characters is sent a code, and one of 255 is answered 400 with INVALID_EMAIL, however often it is asked for', async () => {
      const server = await connect()
      const [longest, tooLong] = [addressOf(254), addressOf(255)]

      expect(await askForCode(server.browser(), longest)).toEqual(OK)
      expect((await enterCode(server.browser(), longest, await server.codeFor(longest))).status).toBe(200)

      for (let asked = 0; asked < 6; asked++) expect(await askForCode(server.browser(), tooLong)).toMatchObject(NO_ADDRESS)
    })

    it('A20: without saying that the code is for signing in is answered 400 with the code VALIDATION_ERROR', async () => {
      const server = await connect()
      const email = newAddress()
      const asked = [{ email }, { email, type: 'email-verification' }, { email, type: 'forget-password' }]
      for (const body of asked) expect(await server.browser().post(ROUTES.askForCode, body)).toMatchObject({ status: 400, body: { code: 'VALIDATION_ERROR' } })
      await expect(server.codeFor(email)).rejects.toThrow()
    })

    it('A4: from one network address the sixth request in ten minutes is answered 429, and after ten minutes without one it is allowed again', async () => {
      const server = await connect()
      const browser = server.browser()
      for (let asked = 0; asked < 5; asked++) expect(await askForCode(browser, newAddress())).toEqual(OK)

      expectTooMany(await askForCode(browser, newAddress()))
      expect(await askForCode(server.browser(), newAddress())).toEqual(OK)

      await server.letMinutesPass(10)
      expect(await askForCode(browser, newAddress())).toEqual(OK)
    })

    it('A4: an address is sent five codes in an hour, whoever asks: the sixth request is answered 429, and the code sent before still signs in', async () => {
      const server = await connect()
      const email = newAddress()
      for (let asked = 0; asked < 5; asked++) expect(await askForCode(server.browser(), email)).toEqual(OK)
      const code = await server.codeFor(email)

      expectTooMany(await askForCode(server.browser(), email))

      expect(await server.codeFor(email)).toBe(code)
      expect((await enterCode(server.browser(), email, code)).status).toBe(200)
    })

    it('A4: a network address is sent twenty codes in a day, whatever email addresses it asks for: the next request is answered 429, the code sent before still signs in, and a day later it is allowed again', async () => {
      const server = await connect()
      const browser = server.browser()
      for (let asked = 0; asked < 20; asked++) {
        if (asked % 5 === 0) await server.letMinutesPass(10)
        expect(await askForCode(browser, newAddress())).toEqual(OK)
      }

      await server.letMinutesPass(10)
      const other = newAddress()
      expect(await askForCode(server.browser(), other)).toEqual(OK)
      const code = await server.codeFor(other)
      expectTooMany(await askForCode(browser, other))
      expect((await enterCode(server.browser(), other, code)).status).toBe(200)

      await server.letMinutesPass(22 * 60)
      expectTooMany(await askForCode(browser, newAddress()))
      await server.letMinutesPass(2 * 60)
      expect(await askForCode(browser, newAddress())).toEqual(OK)
    })

    it('A4: all email addresses together are sent a hundred codes in a day: the next request is answered 429, the code sent before still signs in, and a day later there are codes again', async () => {
      const server = await connect()
      const email = newAddress()
      for (let asked = 0; asked < 99; asked++) expect(await askForCode(server.browser(), newAddress())).toEqual(OK)
      expect(await askForCode(server.browser(), email)).toEqual(OK)
      const code = await server.codeFor(email)

      for (const refused of [email, newAddress()]) expectTooMany(await askForCode(server.browser(), refused))

      expect(await server.codeFor(email)).toBe(code)
      expect((await enterCode(server.browser(), email, code)).status).toBe(200)
      await server.letMinutesPass(23 * 60)
      expectTooMany(await askForCode(server.browser(), newAddress()))
      await server.letMinutesPass(60)
      expect(await askForCode(server.browser(), newAddress())).toEqual(OK)
    })

    it('A4: a code still counts among the day’s for its network address when the account it signed in to is deleted', async () => {
      const server = await connect()
      const { browser } = await signedIn(server)
      await deleteAccount(browser)
      for (let asked = 1; asked < 20; asked++) {
        if (asked % 5 === 0) await server.letMinutesPass(10)
        expect(await askForCode(browser, newAddress())).toEqual(OK)
      }

      await server.letMinutesPass(10)
      expectTooMany(await askForCode(browser, newAddress()))
    })

    it('A4: upper and lower case in an address make no difference: both count as one address', async () => {
      const server = await connect()
      const email = newAddress()
      for (let asked = 0; asked < 5; asked++) expect(await askForCode(server.browser(), asked % 2 ? email.toUpperCase() : email)).toEqual(OK)

      expectTooMany(await askForCode(server.browser(), email.toUpperCase()))
    })
  })

  describe('entering a code', () => {
    it('A2: the right code is answered 200 with the account, its id and its address, and the browser is signed in to it', async () => {
      const server = await connect()
      const [browser, email] = [server.browser(), newAddress()]
      await askForCode(browser, email)

      const entered = await enterCode(browser, email, await server.codeFor(email))

      expect(entered).toMatchObject({ status: 200, body: { user: { id: expect.any(String), email } } })
      const { id } = (entered.body as { user: { id: string } }).user
      expect(id).not.toBe('')
      expect(await sessionOf(browser)).toEqual({ id, email })
      expect(await pullOf(browser, id)).toEqual({ status: 200, body: { cursor: 0, changed: [], live: [], more: false } })
    })

    it('A2: the first sign-in with an address makes its account, and every later one is the same account, on any browser', async () => {
      const server = await connect()
      const first = await signedIn(server)

      const again = await signedIn(server, first.email)
      const other = await signedIn(server)

      expect(again.account).toEqual(first.account)
      expect(other.account.id).not.toBe(first.account.id)
    })

    it('A4: an address in upper case is the account of the same address in lower case, which is how the server names it and where it sends the code', async () => {
      const server = await connect()
      const first = await signedIn(server)
      const [browser, shouted] = [server.browser(), first.email.toUpperCase()]
      await askForCode(browser, shouted)

      const entered = await enterCode(browser, shouted, await server.codeFor(first.email))

      expect(entered).toMatchObject({ status: 200, body: { user: first.account } })
      expect(await sessionOf(browser)).toEqual(first.account)
    })

    it('A3: a wrong code is answered 400 with the code INVALID_OTP, signs nobody in, and the right one still does', async () => {
      const server = await connect()
      const [browser, email] = [server.browser(), newAddress()]
      await askForCode(browser, email)
      const code = await server.codeFor(email)

      expect(await enterCode(browser, email, another(code))).toMatchObject(WRONG_CODE)
      expect(await sessionOf(browser)).toBeNull()

      expect((await enterCode(browser, email, code)).status).toBe(200)
    })

    it('A3: after three wrong tries the code is void: the next try is answered 403 with the code TOO_MANY_ATTEMPTS, also with the right code, and every try after that 400 with INVALID_OTP', async () => {
      const server = await connect()
      const [browser, email] = [server.browser(), newAddress()]
      await askForCode(browser, email)
      const code = await server.codeFor(email)
      for (let tries = 0; tries < 3; tries++) expect(await enterCode(browser, email, another(code))).toMatchObject(WRONG_CODE)

      expect(await enterCode(browser, email, code)).toMatchObject(VOID_CODE)
      expect(await enterCode(browser, email, code)).toMatchObject(WRONG_CODE)

      expect(await sessionOf(browser)).toBeNull()
    })

    it('A3: a code is good for 5 minutes: after that it is answered 400 with the code OTP_EXPIRED', async () => {
      const server = await connect()
      const [early, late] = [newAddress(), newAddress()]
      await askForCode(server.browser(), early)
      await askForCode(server.browser(), late)
      const codes = [await server.codeFor(early), await server.codeFor(late)]

      await server.letMinutesPass(4)
      expect((await enterCode(server.browser(), early, codes[0])).status).toBe(200)

      await server.letMinutesPass(2)
      expect(await enterCode(server.browser(), late, codes[1])).toMatchObject(EXPIRED_CODE)
    })

    it('A3: a code for an address that never asked for one, and a code that has signed in once, are answered like a wrong one', async () => {
      const server = await connect()
      expect(await enterCode(server.browser(), newAddress(), '123456')).toMatchObject(WRONG_CODE)

      const email = newAddress()
      await askForCode(server.browser(), email)
      const code = await server.codeFor(email)
      await enterCode(server.browser(), email, code)

      expect(await enterCode(server.browser(), email, code)).toMatchObject(WRONG_CODE)
    })

    it('A1: a new code takes the place of the one that was sent before', async () => {
      const server = await connect()
      const [browser, email] = [server.browser(), newAddress()]
      await askForCode(browser, email)
      const first = await server.codeFor(email)
      await askForCode(browser, email)
      const second = await server.codeFor(email)

      if (first !== second) expect(await enterCode(browser, email, first)).toMatchObject(WRONG_CODE)
      expect((await enterCode(browser, email, second)).status).toBe(200)
    })

    it('A4: from one network address the sixth code entered in ten minutes is answered 429', async () => {
      const server = await connect()
      const browser = server.browser()
      for (let entered = 0; entered < 5; entered++) expect(await enterCode(browser, newAddress(), '123456')).toMatchObject(WRONG_CODE)

      expectTooMany(await enterCode(browser, newAddress(), '123456'))
    })
  })

  describe('the session', () => {
    it('S6: a browser that nobody is signed in on is told so: the session route answers 200 with null, and a sync request 401 not-signed-in', async () => {
      const browser = (await connect()).browser()
      expect(await browser.get(ROUTES.session)).toEqual({ status: 200, body: null })
      expect(await pullOf(browser, 'whoever')).toEqual({ status: 401, body: { error: 'not-signed-in' } })
    })

    it('S18: a sync request that names another account than the session’s is answered 409 wrong-account', async () => {
      const server = await connect()
      const [anna, ben] = [await signedIn(server), await signedIn(server)]
      expect(await pullOf(anna.browser, ben.account.id)).toEqual({ status: 409, body: { error: 'wrong-account' } })
    })

    it('A10: signing in on a browser that is signed in to another account signs it in to the new one instead', async () => {
      const server = await connect()
      const { browser, account: anna } = await signedIn(server)
      const email = newAddress()
      await askForCode(browser, email)

      expect((await enterCode(browser, email, await server.codeFor(email))).status).toBe(200)

      const ben = await sessionOf(browser)
      expect(ben).toMatchObject({ email })
      expect(await pullOf(browser, anna.id)).toEqual({ status: 409, body: { error: 'wrong-account' } })
    })
  })

  describe('signing out', () => {
    it('A12: is answered 200 with success and ends the session: the session route says null, and a sync request is answered 401 not-signed-in', async () => {
      const { browser, account } = await signedIn(await connect())

      expect(await signOut(browser)).toEqual(OK)

      expect(await sessionOf(browser)).toBeNull()
      expect(await pullOf(browser, account.id)).toEqual({ status: 401, body: { error: 'not-signed-in' } })
    })

    it('A6: every device has its own session: signing out on one leaves the other signed in', async () => {
      const server = await connect()
      const phone = await signedIn(server)
      const tablet = await signedIn(server, phone.email)

      await signOut(phone.browser)

      expect(await sessionOf(tablet.browser)).toEqual(phone.account)
      expect((await pullOf(tablet.browser, phone.account.id)).status).toBe(200)
    })

    it('A12: on a browser that nobody is signed in on is answered 200 with success too', async () => {
      expect(await signOut((await connect()).browser())).toEqual(OK)
    })
  })

  describe('deleting the account', () => {
    const HOUR = 60

    it('A15: is answered 200 with success, and every session of the account is over, on every device: the session route says null, and a sync request is answered 401 not-signed-in', async () => {
      const server = await connect()
      const [phone, other] = [await signedIn(server), await signedIn(server)]
      const tablet = await signedIn(server, phone.email)

      expect(await deleteAccount(phone.browser)).toEqual({ status: 200, body: { success: true, message: 'User deleted' } })

      for (const { browser, account } of [phone, tablet]) {
        expect(await sessionOf(browser)).toBeNull()
        expect(await pullOf(browser, account.id)).toEqual({ status: 401, body: { error: 'not-signed-in' } })
      }
      expect(await sessionOf(other.browser)).toEqual(other.account)
      expect((await pullOf(other.browser, other.account.id)).status).toBe(200)
    })

    it('S16: the address starts over at once: a code sent before is good for nothing, new ones are sent however many it had, and it signs in as another account that holds nothing', async () => {
      const server = await connect()
      const { browser, account, email } = await signedIn(server)
      for (let asked = 0; asked < 4; asked++) await askForCode(server.browser(), email)
      expectTooMany(await askForCode(server.browser(), email))
      const unused = await server.codeFor(email)

      await deleteAccount(browser)

      expect(await enterCode(server.browser(), email, unused)).toMatchObject(WRONG_CODE)
      const again = await signedIn(server, email)
      expect(again.account.id).not.toBe(account.id)
      expect(await pullOf(again.browser, again.account.id)).toEqual({ status: 200, body: { cursor: 0, changed: [], live: [], more: false } })
    })

    it('S16: accounts that are made after one was deleted are other accounts than those that are there', async () => {
      const server = await connect()
      const [gone, stays] = [await signedIn(server), await signedIn(server)]
      await deleteAccount(gone.browser)

      const made = [await signedIn(server), await signedIn(server, gone.email)]

      expect(new Set([gone, stays, ...made].map(({ account }) => account.id)).size).toBe(4)
    })

    it('A16: 24 hours after signing in is answered 400 with the code SESSION_EXPIRED, however lately the session was used, and the account stays', async () => {
      const server = await connect()
      const { browser, account } = await signedIn(server)
      await server.letMinutesPass(23 * HOUR)
      expect((await pullOf(browser, account.id)).status).toBe(200)
      await server.letMinutesPass(HOUR)

      expect(await deleteAccount(browser)).toMatchObject(OLD_SESSION)

      expect(await sessionOf(browser)).toEqual(account)
      expect((await pullOf(browser, account.id)).status).toBe(200)
    })

    it('A16: in the 24 hours after signing in it goes through, and after them once a new code to the same address was entered, which is the same account', async () => {
      const server = await connect()
      const [early, late] = [await signedIn(server), await signedIn(server)]
      await server.letMinutesPass(24 * HOUR - 1)
      expect(await deleteAccount(early.browser)).toMatchObject(OK)
      await server.letMinutesPass(1)
      expect(await deleteAccount(late.browser)).toMatchObject(OLD_SESSION)

      await askForCode(late.browser, late.email)
      expect(await enterCode(late.browser, late.email, await server.codeFor(late.email))).toMatchObject({ status: 200, body: { user: late.account } })
      expect(await deleteAccount(late.browser)).toMatchObject(OK)

      expect(await sessionOf(late.browser)).toBeNull()
    })

    it('A18: without a session is answered 401 with the code UNAUTHORIZED: for a browser that never signed in, one that signed out, and one whose account is gone already', async () => {
      const server = await connect()
      const [out, gone] = [await signedIn(server), await signedIn(server)]
      await signOut(out.browser)
      await deleteAccount(gone.browser)

      for (const browser of [server.browser(), out.browser, gone.browser]) expect(await deleteAccount(browser)).toMatchObject(NO_SESSION)
    })

    it('A15: a request without a body is answered 400 with the code VALIDATION_ERROR, with a session and without one, and the account stays', async () => {
      const server = await connect()
      const { browser, account } = await signedIn(server)

      for (const asking of [browser, server.browser()]) expect(await asking.post(ROUTES.deleteAccount)).toMatchObject({ status: 400, body: { code: 'VALIDATION_ERROR' } })

      expect(await sessionOf(browser)).toEqual(account)
    })
  })

  describe('a server whose sign-in is not set up', () => {
    it('S3: answers 503 auth-not-configured to every request of the account page and to sync', async () => {
      const browser = (await notSetUp()).browser()
      const unavailable = { status: 503, body: { error: 'auth-not-configured' } }

      expect(await askForCode(browser, newAddress())).toEqual(unavailable)
      expect(await enterCode(browser, newAddress(), '123456')).toEqual(unavailable)
      expect(await signOut(browser)).toEqual(unavailable)
      expect(await deleteAccount(browser)).toEqual(unavailable)
      expect(await browser.get(ROUTES.session)).toEqual(unavailable)
      expect(await pullOf(browser, 'whoever')).toEqual(unavailable)
    })
  })
}
