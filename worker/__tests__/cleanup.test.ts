import { createScheduledController } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { create, deletion, paradiddle, pull, push, versionIn } from '../../src/test/syncContract'
import { cleanUp, dailyCleanup } from '../cleanup'
import worker from '../index'
import { newAddress, server, signIn } from '../test/server'
import { device } from '../test/syncServer'

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

// Every test has a day of its own, and the clock stands still in it unless the test moves it. (Waiting for a
// sign-in code to arrive moves it by a few milliseconds, so a test asks the clock or the table for the instant
// that something was written at.) That is also how a test finds its rows among those of the tests before it.
let start = new Date('2027-06-01T03:00:00Z').getTime()

beforeEach(() => {
  start += 1000 * DAY
  vi.useFakeTimers({ toFake: ['Date'], now: start })
})
afterEach(() => void vi.useRealTimers())

function database(): D1Database {
  if (!env.DB) throw new Error('The tests need the D1 binding DB of wrangler.jsonc')
  return env.DB
}

/** The instants that the rows of a table carry in one column, as milliseconds, for the rows that have `value` in another. */
async function instants(table: string, column: string, where: string, value: unknown): Promise<number[]> {
  const found = await database().prepare(`SELECT "${column}" AS instant FROM "${table}" WHERE "${where}" = ?1 ORDER BY 1`).bind(value).all<{ instant: string | number }>()
  return found.results.map(({ instant }) => new Date(instant).getTime())
}

test('S15: the mark of a deleted record is kept for 30 days and removed after', async () => {
  const account = await device(await signIn(server()))
  const [made] = (await push(account, [create('exercise', 'paradiddle', paradiddle())])).map(versionIn)
  const gone = deletion('exercise', 'paradiddle', made)
  const [deleted] = (await push(account, [gone])).map(versionIn)
  const deletedAt = Date.now()

  await cleanUp(database(), deletedAt + 30 * DAY)
  expect((await pull(account)).changed).toEqual([{ kind: 'exercise', id: 'paradiddle', version: deleted, doc: null, savedAt: gone.savedAt }])

  await cleanUp(database(), deletedAt + 30 * DAY + 1)
  expect(await pull(account)).toEqual({ cursor: deleted, changed: [], live: [] })
})

test('S15: a record that is not deleted stays, however old it is', async () => {
  const account = await device(await signIn(server()))
  await push(account, [create('exercise', 'paradiddle', paradiddle())])
  const before = await pull(account)

  await cleanUp(database(), start + 80 * DAY)

  expect(await pull(account)).toEqual(before)
  expect(before.live).toEqual([['exercise', 'paradiddle']])
})

test('S15: an applied mutation is remembered for 30 days and forgotten after', async () => {
  const account = await device(await signIn(server()))
  const made = create('exercise', 'paradiddle', paradiddle())
  const [version] = (await push(account, [made])).map(versionIn)
  const appliedAt = Date.now()

  await cleanUp(database(), appliedAt + 30 * DAY)
  expect(await push(account, [made])).toEqual([{ status: 'ok', version }])

  await cleanUp(database(), appliedAt + 30 * DAY + 1)
  expect(await push(account, [made])).toEqual([{ status: 'conflict', current: { version, doc: made.doc, savedAt: made.savedAt } }])
})

test('S15: a session is removed once it has run out, not sooner', async () => {
  const browser = await signIn(server())
  const user = (await browser.account())?.id
  const [ends] = await instants('session', 'expiresAt', 'userId', user)
  expect(ends).toBe(Date.now() + 90 * DAY)

  await cleanUp(database(), ends)
  expect(await instants('session', 'expiresAt', 'userId', user)).toEqual([ends])

  await cleanUp(database(), ends + 1)
  expect(await instants('session', 'expiresAt', 'userId', user)).toEqual([])
})

test('S15: a sign-in code is removed once it has run out, not sooner', async () => {
  const email = newAddress()
  await server().browser().askForCode(email)
  const [ends] = await instants('verification', 'expiresAt', 'identifier', `sign-in-otp-${email}`)
  expect(ends).toBe(start + 5 * MINUTE)

  await cleanUp(database(), ends)
  expect(await instants('verification', 'expiresAt', 'identifier', `sign-in-otp-${email}`)).toEqual([ends])

  await cleanUp(database(), ends + 1)
  expect(await instants('verification', 'expiresAt', 'identifier', `sign-in-otp-${email}`)).toEqual([])
})

test('S15: a code that has not run out still signs in after a cleanup', async () => {
  const on = server()
  const email = newAddress()
  const browser = on.browser()
  await browser.askForCode(email)

  await cleanUp(database(), Date.now())

  expect((await browser.enterCode(email, await on.codeFor(email))).status).toBe(200)
  expect(await browser.account()).toMatchObject({ email })
})

test('S15: the record of a sent code is removed once it is older than a day, not sooner', async () => {
  const email = newAddress()
  await server().browser().askForCode(email)

  await cleanUp(database(), start + DAY)
  expect(await instants('codeRequest', 'sentAt', 'email', email)).toEqual([start])

  await cleanUp(database(), start + DAY + 1)
  expect(await instants('codeRequest', 'sentAt', 'email', email)).toEqual([])
})

test('S15: the record of a sign-in attempt is removed once it is older than a day, not sooner', async () => {
  const on = server()
  const [email, later] = [newAddress(), start + 5 * MINUTE]
  const browser = on.browser()
  await browser.askForCode(email)
  const code = await on.codeFor(email)
  vi.setSystemTime(later)
  await browser.enterCode(email, code)
  // One row for asking and one for entering, each with the time of the browser's last request of its kind.
  // A network address has made one request of each kind: the tests' browsers each have an address of their own.
  const attempts = async () => [...(await instants('rateLimit', 'lastRequest', 'lastRequest', start)), ...(await instants('rateLimit', 'lastRequest', 'lastRequest', later))]
  expect(await attempts()).toEqual([start, later])

  await cleanUp(database(), start + DAY)
  expect(await attempts()).toEqual([start, later])

  await cleanUp(database(), start + DAY + 1)
  expect(await attempts()).toEqual([later])

  await cleanUp(database(), later + DAY + 1)
  expect(await attempts()).toEqual([])
})

test('S15: cleaning up twice leaves what cleaning up once left', async () => {
  const account = await device(await signIn(server()))
  const [made] = (await push(account, [create('exercise', 'paradiddle', paradiddle()), create('exercise', 'flam', paradiddle('Flam'))])).map(versionIn)
  await push(account, [deletion('exercise', 'paradiddle', made)])
  vi.setSystemTime(start + 40 * DAY)
  const [, deleted] = (await push(account, [create('exercise', 'drag', paradiddle('Drag')), deletion('exercise', 'flam', made)])).map(versionIn)

  await cleanUp(database(), start + 40 * DAY)
  const once = await pull(account)
  await cleanUp(database(), start + 40 * DAY)

  expect(await pull(account)).toEqual(once)
  expect(once.changed.map(({ id, version }) => [id, version])).toEqual([
    ['drag', deleted],
    ['flam', deleted],
  ])
})

test('S15: the Worker’s scheduled handler cleans up as of the time it was scheduled for', async () => {
  const account = await device(await signIn(server()))
  const [made] = (await push(account, [create('exercise', 'paradiddle', paradiddle())])).map(versionIn)
  await push(account, [deletion('exercise', 'paradiddle', made)])
  const deletedAt = Date.now()

  await worker.scheduled(createScheduledController({ scheduledTime: new Date(deletedAt + 30 * DAY) }))
  expect((await pull(account)).changed).toHaveLength(1)

  await worker.scheduled(createScheduledController({ scheduledTime: new Date(deletedAt + 30 * DAY + 1) }))
  expect((await pull(account)).changed).toEqual([])
})

test('S3: without a database the scheduled handler has nothing to clean, and does not fail', async () => {
  await expect(dailyCleanup({ DB: undefined })({ scheduledTime: start })).resolves.toBeUndefined()
})
