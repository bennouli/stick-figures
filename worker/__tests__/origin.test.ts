import { expect, test } from 'vitest'
import { type Browser, DEV_SERVER, LOCAL, newAddress, PRODUCTION, type Server, server, signIn } from '../test/server'

const ASK_FOR_CODE = '/api/auth/email-otp/send-verification-otp'
const ENTER_CODE = '/api/auth/sign-in/email-otp'

const ELSEWHERE = 'https://elsewhere.example'

async function expectRefused(response: Response): Promise<void> {
  expect(response.status).toBe(403)
  expect(await response.json()).toEqual({ error: 'bad-origin' })
}

test.each<[string, string, string, (on: Server) => Browser | Promise<Browser>]>([
  ['the route that signs in', 'with no cookie', ENTER_CODE, (on) => on.browser()],
  ['the route that signs in', 'with the cookie of a signed-in browser', ENTER_CODE, (on) => signIn(on)],
  ['the route that takes a push', 'with no cookie', '/api/sync', (on) => on.browser()],
  ['the route that takes a push', 'with the cookie of a signed-in browser', '/api/sync', (on) => signIn(on)],
])('S5: a post to %s from another site’s page is refused %s, and nothing has looked at it', async (_, __, path, open) => {
  const on = server()
  const email = newAddress()
  await on.browser().askForCode(email)
  const code = await on.codeFor(email)
  const browser = await open(on)

  await expectRefused(await browser.postFrom(ELSEWHERE, path, { email, otp: code }))

  expect((await on.browser().enterCode(email, code)).status).toBe(200)
})

test.each([
  ['our host over plain http', 'http://gruv.app'],
  ['our host on another port', 'https://gruv.app:8443'],
  ['a host that starts with ours', 'https://gruv.app.elsewhere.example'],
  ['a host that ends with ours', 'https://elsewhere-gruv.app'],
  ['a host like ours but for a dot', 'https://gruvxapp'],
  ['a host that takes ours for a user’s name', 'https://gruv.app@elsewhere.example'],
  ['the domain with www', 'https://www.gruv.app'],
  ['a preview under the domain', 'https://abc123.preview.gruv.app'],
  ['the address before this one', 'https://www.stickfigures.online'],
  ['the address of one of its versions', 'https://abc123-stick-figures.example.workers.dev'],
  ['the dev server', DEV_SERVER],
  ['a page that hides where it is', 'null'],
  ['something that is no page', 'not an origin'],
])('S5: a deployed Worker refuses a post from %s', async (_, page) => {
  await expectRefused(await server().browser().postFrom(page, '/api/sync'))
})

test.each([
  ['the live site', PRODUCTION],
  ['its own host over https', DEV_SERVER.replace('http:', 'https:')],
  ['a host that only starts with its own', 'http://localhost.elsewhere.example:5173'],
])('S5: a Worker on a developer’s machine refuses a post from %s', async (_, page) => {
  await expectRefused(await server(LOCAL).browser(DEV_SERVER).postFrom(page, '/api/sync'))
})

test('S5: a foreign post to a path that does not exist is refused like any other', async () => {
  await expectRefused(await server().browser().postFrom(ELSEWHERE, '/api/nothing-here'))
})

test('S3: a Worker whose accounts are not set up says so whatever page asks: there is nothing that a post could change', async () => {
  const browser = server({ BETTER_AUTH_SECRET: undefined }).browser()

  const answer = await browser.postFrom(ELSEWHERE, ASK_FOR_CODE, { email: newAddress(), type: 'sign-in' })

  expect(answer.status).toBe(503)
  expect(await answer.json()).toEqual({ error: 'auth-not-configured' })
})

test('S5: a post that names no origin is no browser’s, and is let through', async () => {
  const on = server()
  const email = newAddress()

  const asked = await on.browser().postFrom(null, ASK_FOR_CODE, { email, type: 'sign-in' })

  expect(asked.status).toBe(200)
  expect(await on.codeFor(email)).toMatch(/^\d{6}$/)
})

test.each([
  ['GET', 200],
  ['HEAD', 200],
  ['OPTIONS', 404],
] as const)('S5: a request that changes nothing (%s) is answered as ever from another site’s page', async (method, status) => {
  const response = await server().browser().readFrom(ELSEWHERE, method, '/api/health')

  expect(response.status).toBe(status)
})
