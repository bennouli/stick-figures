import { exports } from 'cloudflare:workers'
import { describe, expect, test } from 'vitest'
import { PRODUCTION, server } from '../test/server'

test('the health check says the server is up', async () => {
  const response = await exports.default.fetch(new Request(`${PRODUCTION}/api/health`))

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ ok: true })
})

test('an unknown path under /api is not found, as JSON', async () => {
  const response = await exports.default.fetch(new Request(`${PRODUCTION}/api/nothing-here`))

  expect(response.status).toBe(404)
  expect(await response.json()).toEqual({ error: 'not-found' })
})

test("a path outside /api is answered from the app's static files", async () => {
  const ASSETS = { fetch: async (request: Request) => new Response(`the file for ${new URL(request.url).pathname}`) }

  const response = await server({ ASSETS }).browser().get('/sw.js')

  expect(await response.text()).toBe('the file for /sw.js')
})

test('who am I? Nobody, without a session', async () => {
  const response = await server().browser().get('/api/me')

  expect(response.status).toBe(401)
  expect(await response.json()).toEqual({ error: 'not-signed-in' })
})

describe.each([
  ['no secret to sign sessions with', { BETTER_AUTH_SECRET: undefined }],
  ['no database', { DB: undefined }],
])('a server with %s', (_, missing) => {
  const browser = server(missing).browser()

  test.each([
    ['asking who is signed in', () => browser.get('/api/auth/get-session')],
    ['asking for a sign-in code', () => browser.post('/api/auth/email-otp/send-verification-otp', { email: 'a@example.com', type: 'sign-in' })],
    ['asking who I am', () => browser.get('/api/me')],
  ])('answers %s with: accounts are not set up', async (_, ask) => {
    const response = await ask()

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'auth-not-configured' })
  })

  test('still answers the health check', async () => {
    expect((await browser.get('/api/health')).status).toBe(200)
  })
})
