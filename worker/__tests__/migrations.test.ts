import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { getMigrations } from 'better-auth/db/migration'
import { expect, test } from 'vitest'
import { contentSize } from '../../src/sync/protocol'
import { createAccounts } from '../auth'
import { surroundings } from '../surroundings'
import { database } from '../test/database'
import { newAddress, server } from '../test/server'
import { terminal } from '../test/terminal'

// The tables of migrations/ and the sign-in that needs them. The last two tests take the tables away for a while.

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

test('S13: the migration that brings the limits measures and counts what the accounts hold already', async () => {
  await takeTheTablesAway()
  const [before, after] = [env.TEST_MIGRATIONS.filter(({ name }) => name < '0004'), env.TEST_MIGRATIONS]
  await applyD1Migrations(database(), before)
  const user = (id: string) => database().prepare("INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?1, '', ?1, 1, '', '')").bind(id)
  const record = (account: string, id: string, doc: string | null) =>
    database().prepare("INSERT INTO record (user_id, kind, id, version, doc, saved_at, deleted_at) VALUES (?1, 'exercise', ?2, 1, ?3, 1, ?4)").bind(account, id, doc, doc === null ? 1 : null)
  const contents = ['Übung 🥁', { title: 'Paradiddle\u0000' }]
  await database().batch([
    ...['anna', 'ben', 'carla'].flatMap((id) => [user(id), database().prepare('INSERT INTO account_sync (user_id, seq) VALUES (?1, 7)').bind(id)]),
    ...contents.map((doc, at) => record('anna', `made-${at}`, JSON.stringify(doc))),
    ...['one', 'two', 'three'].map((id) => record('anna', id, null)),
    record('ben', 'made', '0'),
  ])

  await applyD1Migrations(database(), after)

  const totals = await database().prepare('SELECT user_id, seq, records, deletion_marks AS marks, bytes, applied, over_the_day FROM account_sync ORDER BY user_id').all()
  const none = { seq: 7, applied: 0, over_the_day: 0 }
  expect(totals.results).toEqual([
    { ...none, user_id: 'anna', records: 2, marks: 3, bytes: contentSize(contents[0]) + contentSize(contents[1]) },
    { ...none, user_id: 'ben', records: 1, marks: 0, bytes: 1 },
    { ...none, user_id: 'carla', records: 0, marks: 0, bytes: 0 },
  ])
  const sizes = await database().prepare("SELECT size FROM record WHERE user_id = 'anna' ORDER BY id").all<{ size: number }>()
  expect(sizes.results.map(({ size }) => size)).toEqual([...contents.map(contentSize), 0, 0, 0])
})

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
