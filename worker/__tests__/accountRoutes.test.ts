import { env } from 'cloudflare:workers'
import { describe, expect, test } from 'vitest'
import { MAX_ACCOUNT_REQUEST_BYTES } from '../accountRoutes'
import { createAccounts } from '../auth'
import { surroundings } from '../surroundings'
import { database } from '../test/database'
import { type Browser, newAddress, server, signIn } from '../test/server'

const ASK_FOR_CODE = '/api/auth/email-otp/send-verification-otp'
const ENTER_CODE = '/api/auth/sign-in/email-otp'
const SIGN_OUT = '/api/auth/sign-out'
const DELETE_ACCOUNT = '/api/auth/delete-user'
const SESSION = '/api/auth/get-session'

/** The routes that the app uses, each with a request to it and what Better Auth answers a browser that nobody is signed in on. */
const USED = [
  ['POST', ASK_FOR_CODE, { email: 'someone@example.com', type: 'sign-in' }, 200, { success: true }],
  ['POST', ENTER_CODE, { email: 'nobody@example.com', otp: '123456' }, 400, { code: 'INVALID_OTP', message: 'Invalid OTP' }],
  ['POST', SIGN_OUT, {}, 200, { success: true }],
  ['GET', SESSION, undefined, 200, null],
  ['POST', DELETE_ACCOUNT, {}, 401, { code: 'UNAUTHORIZED', message: 'Unauthorized' }],
] as const

/** How many rows the tables have that a request to an account route can add one to, whoever makes it. */
async function rowsLeft() {
  const tables = ['rateLimit', 'codeRequest', 'verification', 'session', 'user']
  const counted = await database().batch<{ rows: number }>(tables.map((table) => database().prepare(`SELECT count(*) AS rows FROM "${table}"`)))
  return Object.fromEntries(tables.map((table, at) => [table, counted[at].results[0].rows]))
}

/** A body as JSON, with spaces after it until it has so many bytes. */
const bodyOf = (body: unknown, bytes: number) => JSON.stringify(body).padEnd(bytes, ' ')

const askingFor = (email: string) => ({ email, type: 'sign-in' })

async function expectTooLarge(answer: Response) {
  expect(answer.status).toBe(413)
  expect(await answer.json()).toEqual({ error: 'too-large' })
}

test('S13: a request for a code whose address has 1.9 million characters is answered 413 too-large, and leaves no row in any table', async () => {
  const before = await rowsLeft()

  const answer = await server().browser().askForCode('a'.repeat(1_900_000))

  await expectTooLarge(answer)
  expect(await rowsLeft()).toEqual(before)
})

test.each([
  ['asks for a code', ASK_FOR_CODE, askingFor('drummer@example.com'), 200],
  ['enters a code', ENTER_CODE, { email: 'nobody@example.com', otp: '123456' }, 400],
  ['signs out', SIGN_OUT, {}, 200],
  ['deletes the account', DELETE_ACCOUNT, {}, 401],
])('S13: a request that %s is read up to 4 KB, and answered 413 too-large from one byte more', async (_, path, body, status) => {
  const browser = server().browser()

  const largest = await browser.postText(path, bodyOf(body, MAX_ACCOUNT_REQUEST_BYTES))
  const larger = await browser.postText(path, bodyOf(body, MAX_ACCOUNT_REQUEST_BYTES + 1))

  expect(MAX_ACCOUNT_REQUEST_BYTES).toBe(4096)
  expect(largest.status).toBe(status)
  await expectTooLarge(larger)
})

test('S13: a request to an account route that does not say how large its body is is given up when it runs over 4 KB, and leaves no row', async () => {
  const before = await rowsLeft()
  const body = bodyOf(askingFor(newAddress()), MAX_ACCOUNT_REQUEST_BYTES + 1)

  const answer = await server().browser().postStream(ASK_FOR_CODE, new Blob([body.slice(0, 1000), body.slice(1000)]).stream())

  await expectTooLarge(answer)
  expect(await rowsLeft()).toEqual(before)
})

test('S13: one that does not say so and stays within 4 KB is read and answered', async () => {
  const on = server()
  const email = newAddress()
  const body = bodyOf(askingFor(email), MAX_ACCOUNT_REQUEST_BYTES)

  const answer = await on.browser().postStream(ASK_FOR_CODE, new Blob([body.slice(0, 1000), body.slice(1000)]).stream())

  expect(answer.status).toBe(200)
  expect(await on.codeFor(email)).toMatch(/^\d{6}$/)
})

test('S13: nothing is read of a body that says it is larger than 4 KB', async () => {
  let read = 0
  const body = new ReadableStream<Uint8Array>({ pull: (stream) => void ((read += 1), stream.close()) }, { highWaterMark: 0 })

  await expectTooLarge(await server().browser().postStream(ASK_FOR_CODE, body, MAX_ACCOUNT_REQUEST_BYTES + 1))

  expect(read).toBe(0)
})

/**
 * Every route that Better Auth has at the installed version, with the options the server gives it: read from
 * what it hands out as its API, by the rules of its own router. A part of a path that can be anything is filled in.
 */
function routesOfTheLibrary(): string[] {
  const accounts = createAccounts(env, surroundings(env))
  if (!accounts) throw new Error('The tests need accounts to be set up')
  const endpoints = Object.values(accounts.auth.api) as Array<{ path?: string; options?: { method?: string | string[]; metadata?: { SERVER_ONLY?: boolean } } }>
  const routed = endpoints.filter(({ path, options }) => path && options && !options.metadata?.SERVER_ONLY)
  return [...new Set(routed.flatMap(({ path, options }) => [options?.method].flat().map((method) => `${method} /api/auth${path?.replaceAll(/:\w+/g, 'anything')}`)))]
}

const used: string[] = USED.map(([method, path]) => `${method} ${path}`)
const unused = routesOfTheLibrary().filter((route) => !used.includes(route))

/** Expects a request to be answered as one to any unknown path is, and to leave no trace: Better Auth has not seen it. */
async function expectNotFound(browser: Browser, method: string, path: string) {
  const before = await rowsLeft()

  const answer = await browser.request(method, path, ['GET', 'HEAD'].includes(method) ? undefined : {})

  expect(answer.status).toBe(404)
  // The answer to a HEAD has no body, whatever it says.
  if (method !== 'HEAD') expect(await answer.json()).toEqual({ error: 'not-found' })
  expect(await rowsLeft()).toEqual(before)
}

describe('which account routes there are', () => {
  test.each(USED)('S1: %s %s is a route: Better Auth answers it', async (method, path, body, status, said) => {
    const answer = await server().browser().request(method, path, body)

    expect(answer.status).toBe(status)
    expect(await answer.json()).toEqual(said)
  })

  test('S1: the routes that the library is asked for are its own: the five that the app uses are among them, and so are those that must not be there', () => {
    expect(routesOfTheLibrary()).toEqual(expect.arrayContaining(used))
    expect(unused).toEqual(
      expect.arrayContaining([
        'POST /api/auth/get-session',
        'GET /api/auth/delete-user/callback',
        'POST /api/auth/update-user',
        'POST /api/auth/update-session',
        'POST /api/auth/sign-in/email',
        'POST /api/auth/sign-up/email',
        'POST /api/auth/email-otp/reset-password',
      ]),
    )
  })

  test.each(unused)('S1: %s, which the library has and the app does not use, is not found, also by a browser that is signed in', async (route) => {
    const [method, path] = route.split(' ')

    await expectNotFound(await signIn(server()), method, path)
  })

  test('S1: requests to 300 paths that nobody has heard of are not found, and leave no row', async () => {
    const browser = server().browser()
    const before = await rowsLeft()

    const answers = await Promise.all(Array.from({ length: 300 }, (_, nth) => browser.get(`/api/auth/invented-${nth}`)))

    expect(answers.map((answer) => answer.status)).toEqual(Array(300).fill(404))
    expect(await rowsLeft()).toEqual(before)
  })

  const variants = USED.flatMap(([method, path]) => {
    const [name] = path.split('/').slice(-1)
    const above = path.slice(0, -name.length)
    return [
      [method, 'with a slash after it', `${path}/`],
      [method, 'with two slashes in it', `${above}/${name}`],
      [method, 'in upper case', path.replace(/[^/]+$/, (last) => last.toUpperCase())],
      [method, 'with a letter encoded', `${above}%${name.charCodeAt(0).toString(16)}${name.slice(1)}`],
      [method, 'with a slash encoded', `${above.slice(0, -1)}%2F${name}`],
      ...['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'].filter((other) => other !== method).map((other) => [other, 'asked with another method', path]),
    ]
  })

  test.each(variants)('S1: %s of a route %s (%s) is not found and does not reach the library', async (method, _, path) => {
    await expectNotFound(server().browser(), method, path)
  })
})
