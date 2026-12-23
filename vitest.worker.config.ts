import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// The Worker's tests run inside the Workers runtime, not in jsdom, so they are a Vitest project of their own
// (see `test.projects` in vite.config.ts) with none of the app's Vite plugins.
export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' } })],
  test: {
    name: 'worker',
    include: ['worker/**/__tests__/**/*.test.ts'],
  },
})
