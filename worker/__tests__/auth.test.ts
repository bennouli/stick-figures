import { env } from 'cloudflare:workers'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { MAX_PUSH_BYTES } from '../../src/sync/protocol'
import { breakable } from '../test/database'
import { type Browser, DEV_SERVER, LOCAL, newAddress, PRODUCTION, server, signIn } from '../test/server'
import { terminal } from '../test/terminal'

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

/** What the database holds of the sign-in code an address was last sent, or null if it holds none. */
async function codeKeptFor(email: string): Promise<string | null> {
  const kept = env.DB?.prepare('SELECT value FROM verification WHERE identifier = ?').bind(`sign-in-otp-${email}`)
  return (await kept?.first<string>('value')) ?? null
}

/** The SHA-256 of a text as a database might hold it: in hex, in base64 and in base64url, without padding. */
async function sha256Of(text: string): Promise<string[]> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  const base64 = btoa(String.fromCharCode(...bytes)).replace(/=+$/, '')
  return [Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(''), base64, base64.replaceAll('+', '-').replaceAll('/', '_')]
}

describe('signing in with a code sent by mail', () => {
  test('A2: a new address is mailed a six-digit code, and entering it signs the browser in as that address', async () => {
    const email = newAddress()
    const on = server()
    const browser = on.browser()

    const asked = await browser.askForCode(email)
    expect(asked.status).toBe(200)
    const code = await on.codeFor(email)
    expect(code).toMatch(/^\d{6}$/)

    const entered = await browser.enterCode(email, code)
    expect(entered.status).toBe(200)

    expect(await browser.account()).toMatchObject({ id: expect.any(String), email })
  })

  test('A1: asking for a code is answered the same whether or not the address has an account, and both are mailed six digits', async () => {
    const on = server()
    const [known, unknown] = [newAddress(), newAddress()]
    await signIn(on, known)

    const answers = [await on.browser().askForCode(known), await on.browser().askForCode(unknown)]

    expect(answers.map((answer) => answer.status)).toEqual([200, 200])
    expect(await answers[0].json()).toEqual(await answers[1].json())
    await vi.waitFor(() => expect(on.mailbox.map((mail) => mail.to)).toEqual([known, known, unknown]))
    for (const mail of on.mailbox) expect(mail.text).toMatch(/ is \d{6}\./)
  })

  test('A1: the database holds neither the code that was mailed nor its SHA-256, and the code still signs in', async () => {
    const email = newAddress()
    const on = server()
    const browser = on.browser()
    await browser.askForCode(email)
    const code = await on.codeFor(email)

    const kept = await codeKeptFor(email)

    expect(kept).toEqual(expect.any(String))
    for (const readable of [code, ...(await sha256Of(code))]) expect(kept).not.toContain(readable)
    expect((await browser.enterCode(email, code === '000000' ? '000001' : '000000')).status).toBe(400)
    expect((await browser.enterCode(email, code)).status).toBe(200)
  })

  test('A1: what the database holds of a code is keyed with the secret: a Worker with another secret takes the code for wrong', async () => {
    const email = newAddress()
    const on = server()
    await on.browser().askForCode(email)
    const code = await on.codeFor(email)

    const elsewhere = server({ BETTER_AUTH_SECRET: 'another-secret-for-the-tests-9876543210' }).browser()

    expect((await elsewhere.enterCode(email, code)).status).toBe(400)
    expect((await on.browser().enterCode(email, code)).status).toBe(200)
  })

  test('A1: what the database holds of a code is its HMAC-SHA-256 under the secret, made out for sign-in codes alone', async () => {
    const email = newAddress()
    const on = server()
    await on.browser().askForCode(email)
    const code = await on.codeFor(email)
    const bytes = new TextEncoder()
    const secret = await crypto.subtle.importKey('raw', bytes.encode(env.BETTER_AUTH_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const hash = new Uint8Array(await crypto.subtle.sign('HMAC', secret, bytes.encode(`sign-in-code:${code}`)))

    expect(await codeKeptFor(email)).toBe(`${Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('')}:0`)
  })

  test('A3: a wrong code is refused and signs nobody in', async () => {
    const email = newAddress()
    const on = server()
    const browser = on.browser()
    await browser.askForCode(email)
    const wrong = (await on.codeFor(email)) === '000000' ? '000001' : '000000'

    const entered = await browser.enterCode(email, wrong)

    expect(entered.status).toBe(400)
    expect(await entered.json()).toMatchObject({ code: 'INVALID_OTP' })
    expect(await browser.account()).toBeNull()
  })

  test('A5: the answer to a request for a code does not wait for the mail to leave', async () => {
    let deliver = () => {}
    const EMAIL: SendEmail = {
      send: () => new Promise((sent) => (deliver = () => sent({ messageId: 'late' }))),
    }

    const asked = await server({ EMAIL }).browser().askForCode(newAddress())

    expect(asked.status).toBe(200)
    deliver()
  })

  test.each([
    ['check a code without signing in', '/email-otp/check-verification-otp'],
    ['verify an address', '/email-otp/verify-email'],
    ['ask for a code to reset a password', '/email-otp/request-password-reset'],
    ['ask for one the older way', '/forget-password/email-otp'],
    ['set a password', '/email-otp/reset-password'],
    ['ask for a code to change the address', '/email-otp/request-email-change'],
    ['change the address', '/email-otp/change-email'],
  ])('A20: a code does nothing but sign in: there is no route to %s', async (_, path) => {
    const email = newAddress()
    const browser = await signIn(server(), email)

    const answer = await browser.post(`/api/auth${path}`, {
      email,
      newEmail: newAddress(),
      otp: '000000',
      password: 'a-password-nobody-asked-for',
      type: 'forget-password',
    })

    expect(answer.status).toBe(404)
    expect(await answer.json()).toEqual({ error: 'not-found' })
  })

  describe('how long the session lasts', () => {
    const start = new Date('2027-01-01T12:00:00Z').getTime()

    /** Signs in at `start`, uses the session `after` that long, and gives the days from `start` to its end. */
    async function daysUntilSessionEnds(used: { after: number }): Promise<number> {
      vi.useFakeTimers({ toFake: ['Date'], now: start })
      const browser = await signIn(server())
      vi.setSystemTime(start + used.after)
      const { session } = await (await browser.get('/api/auth/get-session')).json<{ session: { expiresAt: string } }>()
      // Rounded: signing in takes a few milliseconds of the faked clock.
      return Math.round((new Date(session.expiresAt).getTime() - start) / DAY)
    }

    afterEach(() => vi.useRealTimers())

    test('A6: 90 days from signing in, and the cookie as long', async () => {
      const browser = await signIn(server())

      expect(browser.sessionCookie()).toContain(`Max-Age=${(90 * DAY) / 1000};`)
      expect(await daysUntilSessionEnds({ after: 0 })).toBe(90)
    })

    test('A6: using it a day or more later extends it to 90 days from then', async () => {
      expect(await daysUntilSessionEnds({ after: 2 * DAY })).toBe(92)
    })

    test('A6: using it sooner than that leaves it as it is', async () => {
      expect(await daysUntilSessionEnds({ after: DAY / 2 })).toBe(90)
    })

    /**
     * A device that signed in at `start` and knows its account from then on. From here it only syncs: asking
     * who is signed in would renew the cookie by another route.
     */
    async function signedInDevice(bindings: Partial<Cloudflare.Env> = {}) {
      vi.useFakeTimers({ toFake: ['Date'], now: start })
      const browser = await signIn(server(bindings))
      const account = (await browser.account())?.id ?? ''
      return {
        browser,
        pull: (of = account) => browser.get(`/api/sync?account=${of}`),
        push: (of = account) => browser.post('/api/sync', { account: of, mutations: [] }),
      }
    }
    type SignedInDevice = Awaited<ReturnType<typeof signedInDevice>>

    test.each<[string, (device: SignedInDevice) => Promise<Response>]>([
      ['pulls', (device) => device.pull()],
      ['pushes', (device) => device.push()],
    ])('A6: a device that %s once a day, and asks for nothing else, is still signed in 100 days after signing in', async (_, sync) => {
      const device = await signedInDevice()

      const statuses: number[] = []
      for (let day = 1; day <= 100; day++) {
        vi.setSystemTime(start + day * DAY)
        statuses.push((await sync(device)).status)
      }

      expect(statuses).toEqual(Array(100).fill(200))
    })

    test('A6: a device that has not synced for 90 days is signed out: its cookie has run out and its session has ended', async () => {
      const { browser, pull } = await signedInDevice()
      vi.setSystemTime(start + 90 * DAY + MINUTE)

      expect(browser.sessionCookie()).toBeUndefined()
      expect((await pull()).status).toBe(401)
    })

    /** The session cookie as signing in sets it, for 90 days. */
    const FOR_90_DAYS = [expect.stringMatching(/^__Secure-better-auth\.session_token=[^;]+; Max-Age=7776000; Path=\/; HttpOnly; Secure; SameSite=Lax$/)]

    test('A6: a sync renews the cookie a day after the last time, and not before', async () => {
      const { pull } = await signedInDevice()
      const renewed = async (after: number) => {
        vi.setSystemTime(start + after)
        return (await pull()).headers.getSetCookie()
      }

      // A minute to either side: the clock goes on while a request is answered.
      expect(await renewed(DAY - MINUTE)).toEqual([])
      expect(await renewed(DAY + MINUTE)).toEqual(FOR_90_DAYS)
      expect(await renewed(DAY + 2 * MINUTE)).toEqual([])
      expect(await renewed(2 * DAY)).toEqual([])
      expect(await renewed(2 * DAY + 2 * MINUTE)).toEqual(FOR_90_DAYS)
    })

    test.each<[string, number, (device: SignedInDevice) => Promise<Response>]>([
      ['a pull for another account', 409, (device) => device.pull('another-account')],
      ['a push for another account', 409, (device) => device.push('another-account')],
      ['a pull that names no account', 400, ({ browser }) => browser.get('/api/sync')],
      ['a push that is no JSON', 400, ({ browser }) => browser.postText('/api/sync', 'no JSON')],
      ['a push that is larger than a push may be', 400, ({ browser }) => browser.postText('/api/sync', ' '.repeat(MAX_PUSH_BYTES + 1))],
    ])('A6: %s is refused with %i, and the answer renews the cookie all the same', async (_, status, ask) => {
      const device = await signedInDevice()
      vi.setSystemTime(start + 2 * DAY)

      const answer = await ask(device)

      expect(answer.status).toBe(status)
      expect(answer.headers.getSetCookie()).toEqual(FOR_90_DAYS)
    })

    test('A6: a sync that fails inside the Worker renews the cookie all the same', async () => {
      terminal()
      const { DB, failOn } = breakable()
      const { pull } = await signedInDevice({ DB })
      failOn('record', new Error('D1_ERROR: the database is not there'))
      vi.setSystemTime(start + 2 * DAY)

      const answer = await pull()

      expect(answer.status).toBe(500)
      expect(answer.headers.getSetCookie()).toEqual(FOR_90_DAYS)
    })
  })

  test('P8: signing in sets one cookie, the session’s, which no script can read and which travels over https alone; asking for a code sets none', async () => {
    const on = server()
    const email = newAddress()
    const browser = on.browser()

    const asked = await browser.askForCode(email)
    const entered = await browser.enterCode(email, await on.codeFor(email))

    expect(asked.headers.getSetCookie()).toEqual([])
    expect(entered.headers.getSetCookie()).toEqual([
      expect.stringMatching(/^__Secure-better-auth\.session_token=[^;]+; Max-Age=7776000; Path=\/; HttpOnly; Secure; SameSite=Lax$/),
    ])
  })

  test('A6: every device has a session of its own, and ending one leaves the other signed in', async () => {
    const on = server()
    const email = newAddress()
    const [tablet, laptop] = [await signIn(on, email), await signIn(on, email)]
    const session = (device: Browser) => device.sessionCookie()?.split(';')[0]
    expect(session(tablet)).not.toBe(session(laptop))
    expect(await tablet.account()).toEqual(await laptop.account())

    await tablet.post('/api/auth/sign-out')

    expect(await tablet.account()).toBeNull()
    expect(await laptop.account()).toMatchObject({ email })
  })

  test.each([
    ['of 512 characters is kept as it is', 'x'.repeat(512), 'x'.repeat(512)],
    ['that is longer is cut to 512 characters', `${'x'.repeat(512)}y`, 'x'.repeat(512)],
    ['that is missing is kept as nothing', undefined, ''],
  ])('A6: the browser’s identification in the record of its session %s', async (_, agent, kept) => {
    const on = server()
    const email = newAddress()
    const browser = on.browser(undefined, { agent })
    await browser.askForCode(email)
    await browser.enterCode(email, await on.codeFor(email))
    const user = (await browser.account())?.id

    expect(await env.DB?.prepare('SELECT userAgent FROM session WHERE userId = ?').bind(user).first('userAgent')).toBe(kept)
  })

  test.each([
    ['cannot be deleted', 'delete from "session"', 'POST /api/auth/sign-out failed: the session is still there'],
    ['can neither be deleted nor looked up', 'session', 'POST /api/auth/sign-out failed: APIError'],
  ])('A12: when the session %s, signing out is answered 500 server-error, the browser keeps its cookie, and signing out again ends the session', async (_, statement, logged) => {
    const written = terminal()
    const { DB, failOn, mend } = breakable()
    const browser = await signIn(server({ DB }))
    const cookie = browser.sessionCookie()
    failOn(statement, new Error('D1_ERROR: the database is not there'))

    const answer = await browser.post('/api/auth/sign-out', {})

    expect(answer.status).toBe(500)
    expect(await answer.json()).toEqual({ error: 'server-error' })
    expect(answer.headers.getSetCookie()).toEqual([])
    expect(browser.sessionCookie()).toBe(cookie)
    expect(written()).toEqual([logged])

    mend()
    expect(await browser.account()).not.toBeNull()
    expect((await browser.post('/api/auth/sign-out', {})).status).toBe(200)
    expect(browser.sessionCookie()).toBeUndefined()
    expect(await browser.account()).toBeNull()
  })

  test('A12: signing out that is refused because it was asked for too often is answered 429, not as an error inside the Worker', async () => {
    const written = terminal()
    const on = server()
    const address = '203.0.113.9'
    const email = newAddress()
    const [browser, neighbour] = [on.browser(undefined, { address }), on.browser(undefined, { address })]
    await browser.askForCode(email)
    await browser.enterCode(email, await on.codeFor(email))
    let refused = await neighbour.post('/api/auth/sign-out', {})
    for (let asked = 0; asked < 150 && refused.status !== 429; asked++) refused = await neighbour.post('/api/auth/sign-out', {})
    expect(refused.status).toBe(429)

    const answer = await browser.post('/api/auth/sign-out', {})

    expect(answer.status).toBe(429)
    expect(browser.sessionCookie()).toBeDefined()
    expect(written()).toEqual([])
  })

  test('A6: signing out that fails is no use of the session: it runs out when it would have', async () => {
    terminal()
    const { DB, failOn } = breakable()
    const browser = await signIn(server({ DB }))
    const user = (await browser.account())?.id
    // Last renewed so long ago that any use would renew it.
    const until = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
    await env.DB?.prepare('UPDATE session SET expiresAt = ?2 WHERE userId = ?1').bind(user, until).run()
    failOn('delete from "session"', new Error('D1_ERROR: the database is not there'))

    expect((await browser.post('/api/auth/sign-out', {})).status).toBe(500)

    expect(await env.DB?.prepare('SELECT expiresAt FROM session WHERE userId = ?1').bind(user).first('expiresAt')).toBe(until)
  })

  test('A6: signing out ends the session', async () => {
    const browser = await signIn(server())

    const signedOut = await browser.post('/api/auth/sign-out')

    expect(signedOut.status).toBe(200)
    expect(await browser.account()).toBeNull()
    expect((await browser.get('/api/sync?account=whoever')).status).toBe(401)
  })
})

describe('the hosts the server answers on', () => {
  test('S5: on the live site it signs in, with a cookie that only travels over https', async () => {
    const email = newAddress()

    const browser = await signIn(server(), email, PRODUCTION)

    expect(browser.sessionCookie()).toMatch(/^__Secure-[^;]+;.*; Secure/)
    expect(await browser.account()).toMatchObject({ email })
  })

  // A Worker with every binding and a secret, as the live one has them, under another address than the live site's.
  describe.each([
    ['the address of one version', 'https://abc123-stick-figures.example.workers.dev'],
    ['the Worker’s own address', 'https://stick-figures.example.workers.dev'],
    ['the domain with www', 'https://www.gruv.app'],
    ['the address before this one', 'https://www.stickfigures.online'],
    ['a preview under the domain', 'https://abc123.preview.gruv.app'],
    ['the live host on another port', 'https://gruv.app:8443'],
    ['a local host', DEV_SERVER],
  ])('S5: under %s a deployed Worker', (_, origin) => {
    test.each<[string, (browser: Browser) => Promise<Response>]>([
      ['asking for a code', (browser) => browser.askForCode(newAddress())],
      ['entering a code', (browser) => browser.enterCode(newAddress(), '123456')],
      ['asking who is signed in', (browser) => browser.get('/api/auth/get-session')],
      ['signing out', (browser) => browser.post('/api/auth/sign-out', {})],
      ['deleting the account', (browser) => browser.deleteAccount()],
      ['a pull', (browser) => browser.get('/api/sync?account=whoever')],
      ['a push', (browser) => browser.post('/api/sync', { account: 'whoever', mutations: [] })],
      ['a post from the live site’s page', (browser) => browser.postFrom(PRODUCTION, '/api/sync', {})],
      ['a post from another site’s page', (browser) => browser.postFrom('https://elsewhere.example', '/api/sync', {})],
    ])('S5: answers %s with 404 not-found, and nothing is mailed, stored or logged', async (_, ask) => {
      const written = terminal()
      const on = server()

      const answer = await ask(on.browser(origin))

      expect(answer.status).toBe(404)
      expect(await answer.json()).toEqual({ error: 'not-found' })
      expect(answer.headers.getSetCookie()).toEqual([])
      expect(on.mailbox).toEqual([])
      expect(written()).toEqual([])
    })

    test('S5: does not know a session that began on the live site', async () => {
      const on = server()
      const cookie = (await signIn(on)).sessionCookie()?.split(';')[0]

      const answer = await on.browser(origin).getWithCookie('/api/auth/get-session', cookie ?? '')

      expect(answer.status).toBe(404)
    })

    test('S1: still says that it is up', async () => {
      expect((await server().browser(origin).get('/api/health')).status).toBe(200)
    })
  })

  test.each<[string, (browser: Browser) => Promise<Response>]>([
    ['asking for a code', (browser) => browser.askForCode(newAddress())],
    ['asking who is signed in', (browser) => browser.get('/api/auth/get-session')],
    ['a pull', (browser) => browser.get('/api/sync?account=whoever')],
    ['a push', (browser) => browser.post('/api/sync', {})],
  ])('C2: a preview, which has no bindings, answers %s from its own page with 503 auth-not-configured, from which the app says that signing in is not available', async (_, ask) => {
    const preview = server({ DB: undefined, EMAIL: undefined, BETTER_AUTH_SECRET: undefined, SYNC_LIMIT: undefined })

    const answer = await ask(preview.browser('https://abc123-stick-figures.example.workers.dev'))

    expect(answer.status).toBe(503)
    expect(await answer.json()).toEqual({ error: 'auth-not-configured' })
  })

  test('S5: on the dev server it signs in over plain http, once told which hosts are local', async () => {
    const email = newAddress()

    const browser = await signIn(server(LOCAL), email, DEV_SERVER)

    expect(browser.sessionCookie()).not.toMatch(/Secure/i)
    expect(await browser.account()).toMatchObject({ email })
  })

  test("S5: it refuses a post that another site's page makes with the browser's cookies", async () => {
    const browser = await signIn(server())

    const signedOut = await browser.postFrom('https://elsewhere.example', '/api/auth/sign-out')

    expect(signedOut.status).toBe(403)
    expect(await signedOut.json()).toEqual({ error: 'bad-origin' })
    expect(await browser.account()).not.toBeNull()
  })

  test('S5: it refuses a post from the same host over plain http', async () => {
    const browser = await signIn(server())

    const signedOut = await browser.postFrom(PRODUCTION.replace('https:', 'http:'), '/api/auth/sign-out')

    expect(signedOut.status).toBe(403)
    expect(await signedOut.json()).toEqual({ error: 'bad-origin' })
    expect(await browser.account()).not.toBeNull()
  })
})
