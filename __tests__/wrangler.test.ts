import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const read = (file: string): string => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')

/** `text` without every match of `pattern` that stands outside a string. */
const outsideStrings = (pattern: string, text: string): string =>
  text.replace(new RegExp(`("(?:[^"\\\\]|\\\\.)*")|${pattern}`, 'g'), (_, string?: string) => string ?? '')

/** A file as Wrangler reads it: JSON with comments in it, and with commas before a closing bracket. */
function readJsonc(file: string): unknown {
  return JSON.parse(outsideStrings(',(?=\\s*[}\\]])', outsideStrings('//.*|/\\*[\\s\\S]*?\\*/', read(file))))
}

/** wrangler.jsonc, as far as these tests look at it. */
interface Wrangler {
  workers_dev?: boolean
  preview_urls?: boolean
  d1_databases?: { binding: string; database_id: string }[]
  send_email?: { name: string }[]
  ratelimits?: { name: string; namespace_id: string; simple: { limit: number; period: number } }[]
  assets?: { run_worker_first?: string[]; not_found_handling?: string }
  triggers?: { crons?: string[] }
  previews?: object
}

const live = readJsonc('../wrangler.jsonc') as Wrangler

test('S1: a path under /api/ reaches the Worker before any file is looked up, and a navigation to no file gets the app', () => {
  expect(live.assets).toMatchObject({ run_worker_first: ['/api/*'], not_found_handling: 'single-page-application' })
})

test('C2: the live Worker has its database and the mail service, and is not on workers.dev', () => {
  expect(live.d1_databases).toEqual([expect.objectContaining({ binding: 'DB', database_id: expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/) })])
  expect(live.send_email).toEqual([{ name: 'EMAIL' }])
  expect(live.workers_dev).toBe(false)
})

// A binding that is not listed under `previews`, a preview does not have: it takes none of the live Worker's. The
// block itself has to be there, or there are no previews.
test('C2: a preview has an address, and no database, no mail and no other binding', () => {
  expect(live.preview_urls).toBe(true)
  expect(live.previews).toEqual({})
})

// The Worker runs without this binding too, and then does not count (worker/app.ts). So only this says that it is there.
test('S13: the live Worker has the binding SYNC_LIMIT, which lets an account make 200 sync requests in 60 seconds', () => {
  expect(live.ratelimits).toEqual([{ name: 'SYNC_LIMIT', namespace_id: '1001', simple: { limit: 200, period: 60 } }])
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

/** public/_headers as Cloudflare reads it: a path at the start of a line, and below it, indented, the headers of its files. */
function readHeaders(): Record<string, string[]> {
  const headers: Record<string, string[]> = {}
  let path = ''
  for (const line of read('../public/_headers').split('\n').filter((line) => line.trim() !== '' && !line.trim().startsWith('#'))) {
    if (/^\s/.test(line)) headers[path].push(line.trim())
    else headers[(path = line.trim())] = []
  }
  return headers
}

test('S5: no page of the app can be shown inside a page of another site, and a built file is kept for good', () => {
  expect(readHeaders()).toEqual({
    '/*': ["Content-Security-Policy: frame-ancestors 'none'", 'X-Frame-Options: DENY'],
    '/assets/*': ['Cache-Control: public, max-age=31536000, immutable'],
  })
})
