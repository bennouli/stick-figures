import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

/** The bindings a Worker is given, as far as these tests look at them. */
interface Bindings {
  d1_databases?: { binding: string; database_id: string }[]
  send_email?: { name: string }[]
}

/** `text` without every match of `pattern` that stands outside a string. */
const outsideStrings = (pattern: string, text: string): string =>
  text.replace(new RegExp(`("(?:[^"\\\\]|\\\\.)*")|${pattern}`, 'g'), (_, string?: string) => string ?? '')

/** A file as Wrangler reads it: JSON with comments in it, and with commas before a closing bracket. */
function readJsonc(file: string): unknown {
  const text = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')
  return JSON.parse(outsideStrings(',(?=\\s*[}\\]])', outsideStrings('//.*|/\\*[\\s\\S]*?\\*/', text)))
}

/** wrangler.jsonc, as far as these tests look at it. */
interface Wrangler extends Bindings {
  assets?: { run_worker_first?: string[]; not_found_handling?: string }
  triggers?: { crons?: string[] }
  previews?: Bindings
}

/** What the live Worker is given, and in `previews` what a pull request's preview is given in its place. */
const live = readJsonc('../wrangler.jsonc') as Wrangler

/** A binding that is not listed here, a preview does not have: it takes none of the live Worker's. */
const preview = live.previews

const DATABASE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/** The id of the database that a Worker with these bindings reaches as `DB`. */
const databaseOf = (bindings: Bindings | undefined): string | undefined =>
  bindings?.d1_databases?.find((database) => database.binding === 'DB')?.database_id

test('S1: a path under /api/ reaches the Worker before any file is looked up, and a navigation to no file gets the app', () => {
  expect(live.assets).toMatchObject({ run_worker_first: ['/api/*'], not_found_handling: 'single-page-application' })
})

test('C2: a preview has a database of its own as DB, and never the live one', () => {
  expect(databaseOf(live)).toEqual(expect.stringMatching(DATABASE_ID))
  expect(databaseOf(preview)).toEqual(expect.stringMatching(DATABASE_ID))
  expect(databaseOf(preview)).not.toBe(databaseOf(live))
})

test('C2: a preview has the mail binding, so that it mails a sign-in code and never has to log one', () => {
  expect(preview?.send_email?.map((mail) => mail.name)).toContain('EMAIL')
})

test('S15: one cron trigger runs the cleanup once a day, in the small hours by UTC', () => {
  const [cron, ...more] = live.triggers?.crons ?? []
  expect(more).toEqual([])
  expect(cron).toMatch(/^\d{1,2} \d{1,2} \* \* \*$/)

  const [minute, hour] = cron.split(' ').map(Number)
  expect(minute).toBeLessThan(60)
  expect(hour).toBeGreaterThanOrEqual(1)
  expect(hour).toBeLessThanOrEqual(4)
})
