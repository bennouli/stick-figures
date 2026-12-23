import { env } from 'cloudflare:workers'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { type Browser, DEV_SERVER, LOCAL, newAddress, PRODUCTION, server, signIn } from '../test/server'

const SEND_CODE = '/api/auth/email-otp/send-verification-otp'

const WORKERS_DEV = 'https://stick-figures.bennouli-cloudflare.workers.dev'
const PREVIEW = 'https://accounts-sync-stick-figures.bennouli-cloudflare.workers.dev'
const DAY = 24 * 60 * 60 * 1000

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

  test.each(['email-verification', 'forget-password'])(
    'A20: a code asked for another purpose (%s) is not mailed, so nothing can be done with it',
    async (type) => {
      const email = newAddress()
      const on = server()
      await signIn(on, email)

      await on.browser().post(SEND_CODE, { email, type })
      // Mail goes out after the response. A sign-in that follows has seen its own mail leave, so by then a
      // mail from the request above would have left as well.
      await signIn(on)

      const subjects = on.mailbox.filter((mail) => mail.to === email).map((mail) => mail.subject)
      expect(subjects).toEqual([expect.stringContaining('sign-in code')])
    },
  )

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

  test('A6: signing out ends the session', async () => {
    const browser = await signIn(server())

    const signedOut = await browser.post('/api/auth/sign-out')

    expect(signedOut.status).toBe(200)
    expect(await browser.account()).toBeNull()
    expect((await browser.get('/api/sync?account=whoever')).status).toBe(401)
  })
})

describe('the hosts the server answers on', () => {
  test.each([
    ['production', PRODUCTION],
    ['the workers.dev address', WORKERS_DEV],
    ["a pull request's preview", PREVIEW],
  ])('S5: on %s it signs in, with a cookie that only travels over https', async (_, origin) => {
    const email = newAddress()

    const browser = await signIn(server(), email, origin)

    expect(browser.sessionCookie()).toMatch(/^__Secure-[^;]+;.*; Secure/)
    expect(await browser.account()).toMatchObject({ email })
  })

  test('S5: on the dev server it signs in over plain http, once told which hosts are local', async () => {
    const email = newAddress()

    const browser = await signIn(server(LOCAL), email, DEV_SERVER)

    expect(browser.sessionCookie()).not.toMatch(/Secure/i)
    expect(await browser.account()).toMatchObject({ email })
  })

  test('S5: it does not answer on a local host unless told so', async () => {
    const asked = await server().browser(DEV_SERVER).askForCode(newAddress())

    expect(asked.status).toBe(403)
    expect(await asked.json()).toEqual({ error: 'bad-origin' })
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
