import { exports } from 'cloudflare:workers'
import { describe, expect, test } from 'vitest'
import { PRODUCTION, server } from '../test/server'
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

test('who am I? Nobody, without a session', async () => {
  const response = await server().browser().get('/api/me')

  expect(response.status).toBe(401)
  expect(await response.json()).toEqual({ error: 'not-signed-in' })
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
    ['asking who I am', () => browser.get('/api/me')],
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
