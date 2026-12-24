import { exports } from 'cloudflare:workers'
import { describe, expect, test } from 'vitest'
import { breakable } from '../test/database'
import { type Browser, DEV_SERVER, LOCAL, newAddress, PRODUCTION, server, signIn } from '../test/server'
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

test('S1: no answer under /api/ may be kept on the way, whether it is the health check, an answer about an account, a refusal or an error', async () => {
  terminal()
  const { DB, failOn } = breakable()
  const on = server({ DB })
  const browser = await signIn(on)
  const account = await accountOf(browser)
  const asks: [number, () => Promise<Response>][] = [
    [200, () => browser.get('/api/health')],
    [200, () => browser.get('/api/auth/get-session')],
    [200, () => browser.get(`/api/sync?account=${account}`)],
    [400, () => browser.get('/api/sync')],
    [401, () => on.browser().get('/api/sync?account=whoever')],
    [403, () => browser.postFrom('https://elsewhere.example', '/api/sync')],
    [404, () => browser.get('/api/nothing-here')],
    [404, () => on.browser('https://elsewhere.example').get('/api/auth/get-session')],
    [503, () => server({ DB: undefined }).browser().get('/api/auth/get-session')],
    [500, () => (failOn('record', new Error('broken')), browser.get(`/api/sync?account=${account}`))],
  ]

  for (const [status, ask] of asks) {
    const answer = await ask()
    expect([answer.status, answer.headers.get('cache-control')]).toEqual([status, 'no-store'])
  }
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
    ['an account route that there is none of', () => browser.get('/api/auth/nothing-here')],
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

test.each([
  ['on a developer’s machine the log line of an error also carries the error’s own words', LOCAL, DEV_SERVER, 'GET /api/sync failed: Error: D1_ERROR: no such table: record: SQLITE_ERROR'],
  ['a deployed Worker’s log line never carries them', {}, PRODUCTION, 'GET /api/sync failed: Error'],
])('S1: %s', async (_, where, origin, logged) => {
  const { DB, failOn } = breakable()
  const browser = await signIn(server({ ...where, DB }), newAddress(), origin)
  const account = await accountOf(browser)
  failOn('record', new Error('D1_ERROR: no such table: record: SQLITE_ERROR'))
  const written = terminal()

  const answer = await browser.get(`/api/sync?account=${account}`)

  expect(answer.status).toBe(500)
  expect(await answer.json()).toEqual({ error: 'server-error' })
  // A local Worker has also written the code that signed the browser in.
  expect(written().filter((line) => !line.startsWith('Sign-in code'))).toEqual([logged])
})

test('S1: on a developer’s machine a request under a host the Worker was not told of fails with a line that says so', async () => {
  const written = terminal()

  const answer = await server(LOCAL).browser('http://192.168.1.20:5173').get('/api/auth/get-session')

  expect(answer.status).toBe(500)
  expect(await answer.json()).toEqual({ error: 'server-error' })
  expect(written()).toEqual([expect.stringMatching(/^GET \/api\/auth\/get-session failed: BetterAuthError: .*192\.168\.1\.20:5173/)])
})

test.each<[string, unknown]>([
  ['a text', 'no such table: record, asked by drummer@example.com'],
  ['an object that is no Error', { code: 'SQLITE_ERROR', askedBy: 'drummer@example.com' }],
  ['nothing at all', undefined],
])('S1: a thrown value that is no Error (%s) answers 500 server-error as JSON too, and none of it is logged', async (_, thrown) => {
  const { DB, failOn } = breakable()
  const browser = await signIn(server({ DB }))
  const account = await accountOf(browser)
  failOn('record', thrown)
  const written = terminal()

  const answer = await browser.get(`/api/sync?account=${account}`)

  expect(answer.status).toBe(500)
  expect(answer.headers.get('content-type')).toMatch(/^application\/json/)
  expect(await answer.json()).toEqual({ error: 'server-error' })
  expect(written()).toEqual(['GET /api/sync failed: Error'])
})
