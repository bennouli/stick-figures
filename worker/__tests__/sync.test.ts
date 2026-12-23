import { expect, test } from 'vitest'
import type { SignedInDevice } from '../../src/test/syncContract'
import { type Browser, server, signIn } from '../test/server'
import { device } from '../test/syncServer'

// What only the Worker can show of the sync routes. What any sync server has to do is the contract suite
// (src/test/syncContract.ts), which syncContract.test.ts runs against the Worker.

/** A pull as a browser sends it, with whatever query. */
const PULL = '/api/sync?account=whoever'

/** A push of one exercise that the account does not have, as a browser signed in to `account` sends it. */
const pushOfOne = (account: string) => ({
  account,
  mutations: [{ mutationId: 'm-1', kind: 'exercise', id: 'paradiddle', base: null, doc: { exercise: { title: 'Paradiddle' } }, savedAt: 1_800_000_000_000 }],
})

/** Everything the account holds, as a complete pull returns it. */
async function held(by: SignedInDevice) {
  const answered = await by.pull({ account: by.account })
  if (!answered.ok) throw new Error(`The pull was answered ${answered.error}`)
  return answered.value
}

const NOTHING = { cursor: 0, changed: [], live: [] }

test.each<[string, (browser: Browser) => Promise<Response>]>([
  ['pull', (browser) => browser.get(PULL)],
  ['push', (browser) => browser.post('/api/sync', pushOfOne('whoever'))],
])('S6: a %s without a session is answered 401 not-signed-in', async (_, ask) => {
  const answer = await ask(server().browser())

  expect(answer.status).toBe(401)
  expect(await answer.json()).toEqual({ error: 'not-signed-in' })
})

test('S5: a push from another site’s page is refused with 403 bad-origin, and nothing is applied', async () => {
  const browser = await signIn(server())
  const account = await device(browser)

  const answer = await browser.postFrom('https://elsewhere.example', '/api/sync', pushOfOne(account.account))

  expect(answer.status).toBe(403)
  expect(await answer.json()).toEqual({ error: 'bad-origin' })
  expect(await held(account)).toEqual(NOTHING)
})

test.each([
  ['text that is no JSON', '<html>Bad Gateway</html>'],
  ['JSON that is cut off', '{"account":"whoever","mutations":['],
  ['nothing', ''],
  ['JSON that is no push', '"whoever"'],
])('S13: a push whose body is %s is answered 400 bad-request', async (_, body) => {
  const browser = await signIn(server())

  const answer = await browser.postText('/api/sync', body)

  expect(answer.status).toBe(400)
  expect(await answer.json()).toEqual({ error: 'bad-request' })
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
