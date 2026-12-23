import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'

// Runs before every test file. Each file starts on an empty database of its own, and this gives it the tables.
if (!env.DB) throw new Error('The tests need the D1 binding DB of wrangler.jsonc')
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
