import { expect, test } from 'vitest'
import { MAX_ACCOUNT_REQUEST_BYTES } from '../accountRoutes'
import { database } from '../test/database'
import { newAddress, server } from '../test/server'

const ASK_FOR_CODE = '/api/auth/email-otp/send-verification-otp'
const ENTER_CODE = '/api/auth/sign-in/email-otp'
const SIGN_OUT = '/api/auth/sign-out'
const DELETE_ACCOUNT = '/api/auth/delete-user'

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
