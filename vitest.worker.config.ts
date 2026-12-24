import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// The Worker's tests run inside the Workers runtime, not in jsdom, so they are a Vitest project of their own
// (see `test.projects` in vite.config.ts) with none of the app's Vite plugins.
export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          // The tests run as the Worker runs on Cloudflare. The plugin also reads .dev.vars, which a checkout
          // may or may not have, so both of that file's values are set here, where they win.
          BETTER_AUTH_SECRET: 'a-secret-for-the-tests-only-0123456789',
          AUTH_LOCAL_HOSTS: '',
          // D1 starts empty in every test file; worker/test/applyMigrations.ts applies these.
          TEST_MIGRATIONS: await readD1Migrations('./migrations'),
        },
      },
    }),
  ],
  test: {
    name: 'worker',
    include: ['worker/**/__tests__/**/*.test.ts'],
    setupFiles: ['./worker/test/applyMigrations.ts'],
    // A test that catches the log (worker/test/terminal.ts) gives it back when it ends.
    restoreMocks: true,
    // Some tests fill an account to its limit of live records through real pushes into D1. That takes a third
    // of a second on an idle machine and has passed five on a loaded one, which is Vitest's default limit.
    testTimeout: 20_000,
  },
}))
