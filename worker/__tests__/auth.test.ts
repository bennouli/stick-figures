import { afterEach, describe, expect, test, vi } from 'vitest'
import { type Browser, newAddress, PRODUCTION, server, signIn } from '../test/server'

const SEND_CODE = '/api/auth/email-otp/send-verification-otp'

const WORKERS_DEV = 'https://stick-figures.bennouli-cloudflare.workers.dev'
const PREVIEW = 'https://accounts-sync-stick-figures.bennouli-cloudflare.workers.dev'
const DEV_SERVER = 'http://localhost:5173'

/** What .dev.vars adds on a developer's machine. */
const LOCAL = { AUTH_LOCAL_HOSTS: '127.0.0.1:*, localhost:*' }

const DAY = 24 * 60 * 60 * 1000

async function whoAmI(browser: Browser): Promise<unknown> {
  return (await browser.get('/api/me')).json()
}

describe('signing in with a code sent by mail', () => {
  test('a new address is mailed a six-digit code, and entering it signs the browser in as that address', async () => {
    const email = newAddress()
    const on = server()
    const browser = on.browser()

    const asked = await browser.askForCode(email)
    expect(asked.status).toBe(200)
    const code = await on.codeFor(email)
    expect(code).toMatch(/^\d{6}$/)

    const entered = await browser.enterCode(email, code)
    expect(entered.status).toBe(200)

    const me = await browser.get('/api/me')
    expect(me.status).toBe(200)
    expect(await me.json()).toEqual({ id: expect.any(String), email })
  })

  test('a wrong code is refused and signs nobody in', async () => {
    const email = newAddress()
    const on = server()
    const browser = on.browser()
    await browser.askForCode(email)
    const wrong = (await on.codeFor(email)) === '000000' ? '000001' : '000000'

    const entered = await browser.enterCode(email, wrong)

    expect(entered.status).toBe(400)
    expect(await entered.json()).toMatchObject({ code: 'INVALID_OTP' })
    expect((await browser.get('/api/me')).status).toBe(401)
  })

  test('the answer to a request for a code does not wait for the mail to leave', async () => {
    let deliver = () => {}
    const EMAIL: SendEmail = {
      send: () => new Promise((sent) => (deliver = () => sent({ messageId: 'late' }))),
    }

    const asked = await server({ EMAIL }).browser().askForCode(newAddress())

    expect(asked.status).toBe(200)
    deliver()
  })

  test.each(['email-verification', 'forget-password'])(
    'a code asked for another purpose (%s) is not mailed, so nothing can be done with it',
    async (type) => {
      const email = newAddress()
      const on = server()
      await signIn(on, email)

      await on.browser().post(SEND_CODE, { email, type })
      // Mail goes out after the response. A sign-in that follows has seen its own mail leave, so by then a
      // mail from the request above would have left as well.
      await signIn(on)

      const subjects = on.mailbox.filter((mail) => mail.to === email).map((mail) => mail.subject)
      expect(subjects).toEqual([expect.stringContaining('Anmeldecode')])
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
  ])('a code does nothing but sign in: there is no route to %s', async (_, path) => {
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

    test('90 days from signing in, and the cookie as long', async () => {
      const browser = await signIn(server())

      expect(browser.sessionCookie()).toContain(`Max-Age=${(90 * DAY) / 1000};`)
      expect(await daysUntilSessionEnds({ after: 0 })).toBe(90)
    })

    test('using it a day or more later extends it to 90 days from then', async () => {
      expect(await daysUntilSessionEnds({ after: 2 * DAY })).toBe(92)
    })

    test('using it sooner than that leaves it as it is', async () => {
      expect(await daysUntilSessionEnds({ after: DAY / 2 })).toBe(90)
    })
  })

  test('signing out ends the session', async () => {
    const browser = await signIn(server())

    const signedOut = await browser.post('/api/auth/sign-out')

    expect(signedOut.status).toBe(200)
    expect((await browser.get('/api/me')).status).toBe(401)
  })
})

describe('the hosts the server answers on', () => {
  test.each([
    ['production', PRODUCTION],
    ['the workers.dev address', WORKERS_DEV],
    ["a pull request's preview", PREVIEW],
  ])('on %s it signs in, with a cookie that only travels over https', async (_, origin) => {
    const email = newAddress()

    const browser = await signIn(server(), email, origin)

    expect(browser.sessionCookie()).toMatch(/^__Secure-[^;]+;.*; Secure/)
    expect(await whoAmI(browser)).toMatchObject({ email })
  })

  test('on the dev server it signs in over plain http, once told which hosts are local', async () => {
    const email = newAddress()

    const browser = await signIn(server(LOCAL), email, DEV_SERVER)

    expect(browser.sessionCookie()).not.toMatch(/Secure/i)
    expect(await whoAmI(browser)).toMatchObject({ email })
  })

  test('told which hosts are local, it answers on those alone', async () => {
    const asked = await server(LOCAL).browser().askForCode(newAddress())

    expect(asked.ok).toBe(false)
  })

  test('it does not answer on a local host unless told so', async () => {
    const asked = await server().browser(DEV_SERVER).askForCode(newAddress())

    expect(asked.ok).toBe(false)
  })

  test("it refuses a post that another site's page makes with the browser's cookies", async () => {
    const browser = await signIn(server())

    const signedOut = await browser.postFrom('https://elsewhere.example', '/api/auth/sign-out')

    expect(signedOut.status).toBe(403)
    expect(await signedOut.json()).toMatchObject({ code: 'INVALID_ORIGIN' })
    expect((await browser.get('/api/me')).status).toBe(200)
  })

  test('it refuses a post from the same host over plain http', async () => {
    const browser = await signIn(server())

    const signedOut = await browser.postFrom(PRODUCTION.replace('https:', 'http:'), '/api/auth/sign-out')

    expect(signedOut.status).toBe(403)
  })
})
