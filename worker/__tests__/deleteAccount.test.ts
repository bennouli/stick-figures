import { expect, test } from 'vitest'
import { create, deletion, paradiddle, pull, push, versionIn } from '../../src/test/sync.contract'
import { breakable, database } from '../test/database'
import { type Browser, newAddress, type Server, server, signIn } from '../test/server'
import { device } from '../test/syncServer'
import { terminal } from '../test/terminal'

// Deleting an account, as a browser asks for it: through Better Auth's own route (rules S16 and A18).

/** The request, as worker/test/server.ts sends it for `deleteAccount()`: a POST of an empty JSON object to this path. */
const DELETE = '/api/auth/delete-user'

/** The answers of Better Auth's route that a device has to tell apart, as the route words them. */
const DELETED = { success: true, message: 'User deleted' }
const NO_SESSION = { code: 'UNAUTHORIZED', message: 'Unauthorized' }

/** The tables that hold rows of an account, each with the column that names the account: its id, or its address. */
const TABLES = [
  ['user', 'id'],
  ['session', 'userId'],
  ['account', 'userId'],
  ['account_sync', 'user_id'],
  ['record', 'user_id'],
  ['applied_mutation', 'user_id'],
  ['codeRequest', 'email'],
] as const

type Account = { id: string; email: string }

/** How many rows each table holds of an account. */
async function rowsOf({ id, email }: Account) {
  const counted = await database().batch<{ rows: number }>(
    TABLES.map(([table, column]) => database().prepare(`SELECT count(*) AS rows FROM "${table}" WHERE "${column}" = ?1`).bind(column === 'email' ? email : id)),
  )
  return Object.fromEntries(TABLES.map(([table], at) => [table, counted[at].results[0].rows]))
}

const NO_ROWS = { user: 0, session: 0, account: 0, account_sync: 0, record: 0, applied_mutation: 0, codeRequest: 0 }

/**
 * A browser signed in to a new account that holds an exercise, the mark of a deleted routine, and the
 * mutations that made them. It also holds a sign-in row. Signing in with a code leaves none, so one is put
 * there, as another way to sign in would leave it: the table has to let it go with the user all the same.
 */
async function accountWithRecords(on: Server, email = newAddress()): Promise<{ browser: Browser; account: Account }> {
  const browser = await signIn(on, email)
  const synced = await device(browser)
  const [made] = (await push(synced, [create('exercise', 'paradiddle', paradiddle()), create('routine', 'warm-up', { id: 'warm-up', name: 'Warm-up', items: [] })])).map(versionIn)
  await push(synced, [deletion('routine', 'warm-up', made)])
  const now = new Date().toISOString()
  await database().prepare('INSERT INTO account (id, accountId, providerId, userId, createdAt, updatedAt) VALUES (?1, ?2, ?3, ?2, ?4, ?4)').bind(`sign-in-row-of-${synced.account}`, synced.account, 'another-way-to-sign-in', now).run()
  return { browser, account: { id: synced.account, email } }
}

test('S16: deleting an account removes its user, its sessions and sign-in rows, every row it has in the three sync tables and the record of codes sent to its address', async () => {
  const on = server()
  const { browser, account } = await accountWithRecords(on)
  // A second device of the account, so there are two sessions to remove.
  await signIn(on, account.email)
  expect(await rowsOf(account)).toEqual({ user: 1, session: 2, account: 1, account_sync: 1, record: 2, applied_mutation: 3, codeRequest: 2 })

  const answer = await browser.deleteAccount()

  expect(answer.status).toBe(200)
  expect(await answer.json()).toEqual(DELETED)
  expect(await rowsOf(account)).toEqual(NO_ROWS)
  expect(browser.sessionCookie()).toBeUndefined()
})

test('S16: deleting one account leaves another account as it is, with its rows, its session and the record of its codes', async () => {
  const on = server()
  const [mine, theirs] = [await accountWithRecords(on), await accountWithRecords(on)]
  const before = await rowsOf(theirs.account)

  await mine.browser.deleteAccount()

  expect(await rowsOf(mine.account)).toEqual(NO_ROWS)
  expect(await rowsOf(theirs.account)).toEqual(before)
  expect(await theirs.browser.account()).toMatchObject(theirs.account)
  expect((await pull(await device(theirs.browser))).live).toEqual([['exercise', 'paradiddle']])
})

test.each([
  ['the record of the codes its address was sent', 'codeRequest'],
  ['its user', 'DELETE FROM "user"'],
])('S16: an account is deleted in one step: when removing %s fails, nothing of it is removed and it stays signed in', async (_, statement) => {
  terminal()
  const { DB, failOn } = breakable()
  const on = server({ DB })
  const { browser, account } = await accountWithRecords(on)
  const before = await rowsOf(account)
  failOn(statement, new Error('D1_ERROR: the database is not there'))

  const answer = await browser.deleteAccount()

  expect(answer.status).toBe(500)
  expect(await answer.json()).toEqual({ error: 'server-error' })
  expect(await rowsOf(account)).toEqual(before)
  expect(await browser.account()).toMatchObject(account)
})

test('S16: the account is gone before Better Auth removes anything itself: when that fails, nothing of the account is left', async () => {
  terminal()
  const { DB, failOn } = breakable()
  const on = server({ DB })
  const { browser, account } = await accountWithRecords(on)
  // The first statement of Better Auth's own delete. It writes its SQL in lower case.
  failOn('delete from "session"', new Error('D1_ERROR: the database is not there'))

  const answer = await browser.deleteAccount()

  expect(answer.status).toBe(500)
  expect(await answer.json()).toEqual({ error: 'server-error' })
  expect(await rowsOf(account)).toEqual(NO_ROWS)
  expect(await browser.account()).toBeNull()
})

test('A19: a delete that arrives after the account is gone is answered 401, as it is for a browser that never signed in', async () => {
  const on = server()
  const email = newAddress()
  // Two devices of one account. To the server, the second one's request is what a request is that is sent
  // again because its answer was lost: it carries the cookie of a session that is no longer there.
  const [tablet, laptop] = [await signIn(on, email), await signIn(on, email)]
  await tablet.deleteAccount()

  const late = await laptop.deleteAccount()
  const never = await on.browser().deleteAccount()

  expect([late.status, never.status]).toEqual([401, 401])
  expect([await late.json(), await never.json()]).toEqual([NO_SESSION, NO_SESSION])
})

test('A18: another device of the account finds no session at its next request: its sync is answered 401 not-signed-in', async () => {
  const on = server()
  const email = newAddress()
  const [tablet, laptop] = [await signIn(on, email), await signIn(on, email)]
  const account = (await device(laptop)).account

  await tablet.deleteAccount()

  const answers = [await laptop.get(`/api/sync?account=${account}`), await laptop.post('/api/sync', { account, mutations: [create('exercise', 'paradiddle', paradiddle())] })]
  expect(answers.map((answer) => answer.status)).toEqual([401, 401])
  for (const answer of answers) expect(await answer.json()).toEqual({ error: 'not-signed-in' })
  expect(await laptop.account()).toBeNull()
})

test('A10: an address whose account was deleted signs in again at once, as a different account with nothing stored', async () => {
  const on = server()
  const { browser, account } = await accountWithRecords(on)
  // The address has had every code it may be sent in an hour (rule A4): one to sign in, and four more.
  for (let asked = 0; asked < 4; asked++) await on.browser().askForCode(account.email)
  expect((await on.browser().askForCode(account.email)).status).toBe(429)
  await browser.deleteAccount()

  const again = await device(await signIn(on, account.email))

  expect(again.account).not.toBe(account.id)
  expect(await pull(again)).toEqual({ cursor: 0, changed: [], live: [] })
  expect(await push(again, [create('exercise', 'paradiddle', paradiddle())])).toEqual([{ status: 'ok', version: 1 }])
})

test('S5: a delete from another site’s page is refused with 403 bad-origin, and the account stays', async () => {
  const on = server()
  const { browser, account } = await accountWithRecords(on)
  const before = await rowsOf(account)

  const answer = await browser.postFrom('https://elsewhere.example', DELETE, {})

  expect(answer.status).toBe(403)
  expect(await answer.json()).toEqual({ error: 'bad-origin' })
  expect(await rowsOf(account)).toEqual(before)
})

test('A16: the request is a POST with a JSON object, if an empty one: without a body nothing is deleted', async () => {
  const on = server()
  const { browser, account } = await accountWithRecords(on)
  const before = await rowsOf(account)

  const bare = await browser.post(DELETE)

  expect(bare.status).toBe(400)
  expect(await bare.json()).toMatchObject({ code: 'VALIDATION_ERROR' })
  expect(await rowsOf(account)).toEqual(before)
  expect(await (await browser.post(DELETE, {})).json()).toEqual(DELETED)
})
