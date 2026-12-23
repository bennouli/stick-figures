import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { getMigrations } from 'better-auth/db/migration'
import { expect, test } from 'vitest'
import { createAccounts } from '../auth'
import { surroundings } from '../surroundings'
import { database } from '../test/database'
import { newAddress, server } from '../test/server'
import { terminal } from '../test/terminal'

// The tables of migrations/ and the sign-in that needs them. The last test takes the tables away for a while.

// Better Auth's own check of the tables is off (worker/authOptions.ts), so this is what notices a table or a
// column that an option of sign-in needs and no migration makes.
test('S3: the migrations make every table and every column that sign-in needs', async () => {
  const accounts = createAccounts(env, surroundings(env))
  if (!accounts) throw new Error('The tests need accounts to be set up')

  const { toBeCreated, toBeAdded } = await getMigrations(accounts.auth.options)

  expect({ toBeCreated, toBeAdded }).toEqual({ toBeCreated: [], toBeAdded: [] })
})

/** Leaves the database as it is when it has just been created: with no table, and no migration noted as applied. */
async function takeTheTablesAway() {
  const tables = await database().prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY rowid DESC").all<{ name: string }>()
  // Last made, first dropped: a table is made after the ones it refers to.
  await database().batch(tables.results.map(({ name }) => database().prepare(`DROP TABLE "${name}"`)))
}

test('S3: a Worker that started before the migrations were applied signs in as soon as they are, without being started again', async () => {
  terminal()
  await takeTheTablesAway()
  const on = server()
  const browser = on.browser()
  const email = newAddress()
  // Asked twice: what it found the first time must not stand in the way later.
  expect([(await browser.askForCode(email)).status, (await browser.askForCode(email)).status]).toEqual([500, 500])

  await applyD1Migrations(database(), env.TEST_MIGRATIONS)

  expect((await browser.askForCode(email)).status).toBe(200)
  expect((await browser.enterCode(email, await on.codeFor(email))).status).toBe(200)
  expect(await browser.account()).toMatchObject({ email })
})
