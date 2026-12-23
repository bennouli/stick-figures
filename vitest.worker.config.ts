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
  },
}))
