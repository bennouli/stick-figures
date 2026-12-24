import { defineConfig, devices } from '@playwright/test'

/**
 * Playback as three browsers make it: the app's own modules render their sound faster than real time, and the tests
 * measure it. Run them with `npm run test:sound`, which uses the Playwright Linux image: it has all three browsers.
 */

const ORIGIN = 'http://127.0.0.1:6008'

export default defineConfig({
  testDir: './sound',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: { baseURL: ORIGIN },
  webServer: { command: 'node visual/serve.mjs sound-static 6008', url: `${ORIGIN}/index.html`, reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
})
