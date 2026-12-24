import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeEach } from 'vitest'

// Runs before every test file. Each file starts on an empty database of its own, and this gives it the tables.
if (!env.DB) throw new Error('The tests need the D1 binding DB of wrangler.jsonc')
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)

// Every test starts with all the sign-in codes of the day. There is a limit for all addresses together (rule A4),
// and the tests of one file, most of which sign somebody in, would use it up between them.
beforeEach(async () => void (await env.DB?.prepare('DELETE FROM codeRequest').run()))
