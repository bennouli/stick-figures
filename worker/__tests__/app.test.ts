import { exports } from 'cloudflare:workers'
import { describe, expect, test } from 'vitest'
import { breakable } from '../test/database'
import { type Browser, newAddress, PRODUCTION, server, signIn } from '../test/server'
import { terminal } from '../test/terminal'

test('S1: the health check says the server is up', async () => {
  const response = await exports.default.fetch(new Request(`${PRODUCTION}/api/health`))

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ ok: true })
})

test('S1: an unknown path under /api is not found, as JSON', async () => {
  const response = await exports.default.fetch(new Request(`${PRODUCTION}/api/nothing-here`))

  expect(response.status).toBe(404)
  expect(await response.json()).toEqual({ error: 'not-found' })
})

test("S1: a path outside /api is answered from the app's static files", async () => {
  const ASSETS = { fetch: async (request: Request) => new Response(`the file for ${new URL(request.url).pathname}`) }

  const response = await server({ ASSETS }).browser().get('/sw.js')

  expect(await response.text()).toBe('the file for /sw.js')
})

test('S1: the route /api/me is gone: it is not found, also by a browser that is signed in', async () => {
  const browser = await signIn(server())

  const response = await browser.get('/api/me')

  expect(response.status).toBe(404)
  expect(await response.json()).toEqual({ error: 'not-found' })
})

describe.each([
  ['no secret to sign sessions with', { BETTER_AUTH_SECRET: undefined }],
  ['no database', { DB: undefined }],
  ['no way to send mail', { EMAIL: undefined }],
])('S3: a deployed server with %s', (_, missing) => {
  const browser = server(missing).browser()

  test.each([
    ['asking who is signed in', () => browser.get('/api/auth/get-session')],
    ['asking for a sign-in code', () => browser.askForCode('a@example.com')],
    ['a pull', () => browser.get('/api/sync?account=whoever')],
    ['a push', () => browser.post('/api/sync', { account: 'whoever', mutations: [] })],
  ])('S3: answers %s with: accounts are not set up, and logs nothing', async (_, ask) => {
    const written = terminal()

    const response = await ask()

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'auth-not-configured' })
    expect(written()).toEqual([])
  })

  test('S3: still answers the health check', async () => {
    expect((await browser.get('/api/health')).status).toBe(200)
  })
})

const ASK_FOR_CODE = 'POST /api/auth/email-otp/send-verification-otp failed: Error'

/** The id of the account a browser is signed in to, which its sync requests name. */
const accountOf = async (browser: Browser) => (await browser.account())?.id

test.each<[string, string, string, (browser: Browser, email: string, code: string) => Promise<Response>]>([
  ['asking for a code when requests cannot be counted', 'rateLimit', ASK_FOR_CODE, (browser, email) => browser.askForCode(email)],
  ['asking for a code when codes cannot be counted', 'codeRequest', ASK_FOR_CODE, (browser, email) => browser.askForCode(email)],
  ['asking for a code that cannot be kept', 'verification', ASK_FOR_CODE, (browser, email) => browser.askForCode(email)],
  [
    'entering a code that cannot be looked up',
    'verification',
    'POST /api/auth/sign-in/email-otp failed: Error',
    (browser, email, code) => browser.enterCode(email, code),
  ],
  // With a query, which the log leaves out: the sync routes will name the account there.
  [
    'asking who is signed in when sessions cannot be read',
    'session',
    'GET /api/auth/get-session failed: Better Auth answered 500',
    (browser) => browser.get('/api/auth/get-session?of=' + encodeURIComponent(browser.sessionCookie() ?? '')),
  ],
  // The query of a sync request names the account, and the body of a push holds what the user made.
  [
    'a pull when sessions cannot be read',
    'session',
    'GET /api/sync failed: APIError',
    (browser) => browser.get('/api/sync?account=' + encodeURIComponent(browser.sessionCookie() ?? '')),
  ],
  ['a pull when records cannot be read', 'record', 'GET /api/sync failed: Error', async (browser) => browser.get(`/api/sync?account=${await accountOf(browser)}`)],
  [
    'a push when the counter cannot be raised',
    'account_sync',
    'POST /api/sync failed: Error',
    async (browser, email, code) =>
      browser.post('/api/sync', {
        account: await accountOf(browser),
        mutations: [{ mutationId: 'm-1', kind: 'exercise', id: 'paradiddle', base: null, doc: { title: `${email} ${code}` }, savedAt: 1 }],
      }),
  ],
])(
  'S1: %s answers 500 server-error as JSON, and the log names the request and not what was in it',
  async (_, table, logged, ask) => {
    const { DB, failOn } = breakable()
    const on = server({ DB })
    const email = newAddress()
    const browser = await signIn(on, email)
    await browser.askForCode(email)
    const code = await on.codeFor(email)
    const cookie = browser.sessionCookie()?.split(';')[0]
    failOn(table, new Error(`D1_ERROR: no such table: ${table}, asked by ${email} with ${code} and ${cookie}: SQLITE_ERROR`))
    const written = terminal()

    const answer = await ask(browser, email, code)

    expect(answer.status).toBe(500)
    expect(answer.headers.get('content-type')).toMatch(/^application\/json/)
    expect(await answer.json()).toEqual({ error: 'server-error' })
    expect(written()).toEqual([logged])
  },
)
