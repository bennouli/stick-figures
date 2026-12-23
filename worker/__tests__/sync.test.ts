import { expect, test } from 'vitest'
import { server, signIn } from '../test/server'

// What only the Worker can show of the sync routes. What any sync server has to do is the contract suite
// (src/test/syncContract.ts), which syncContract.test.ts runs against the Worker.

/** A pull as a browser sends it, with whatever query. */
const PULL = '/api/sync?account=whoever'

test('S6: a pull without a session is answered 401 not-signed-in', async () => {
  const answer = await server().browser().get(PULL)

  expect(answer.status).toBe(401)
  expect(await answer.json()).toEqual({ error: 'not-signed-in' })
})

test.each([
  ['names no account', ''],
  ['names an empty account', '?account='],
  ['has a since that is no number', '?account=whoever&since=yesterday'],
  ['has a since below 0', '?account=whoever&since=-1'],
  ['has a since that is no whole number', '?account=whoever&since=1.5'],
])('S14: a pull that %s is answered 400 bad-request', async (_, query) => {
  const browser = await signIn(server())

  const answer = await browser.get(`/api/sync${query}`)

  expect(answer.status).toBe(400)
  expect(await answer.json()).toEqual({ error: 'bad-request' })
})
