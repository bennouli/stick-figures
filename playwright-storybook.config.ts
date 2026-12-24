import { defineConfig, devices } from '@playwright/test'

/**
 * Screenshot tests of the built Storybook. Run them with `npm run test:visual`, which uses the Playwright
 * Linux image that CI uses too: text renders differently on every other system, so baselines written
 * elsewhere do not match.
 */

const ORIGIN = 'http://127.0.0.1:6007'

/**
 * One project per target viewport. Its name ends up in the baseline's file name. The app follows the system's
 * dark or light setting, so each project names one: Playwright's own default is light.
 */
const viewport = (name: string, width: number, height: number, colorScheme: 'dark' | 'light' = 'dark') => ({
  name,
  use: { ...devices['Desktop Chrome'], viewport: { width, height }, deviceScaleFactor: 1, colorScheme },
})

export default defineConfig({
  testDir: './visual',
  // Flat: one folder, every baseline named after its story or state and its project.
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}-{projectName}{ext}',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['blob']] : [['list'], ['html', { open: 'never' }]],
  expect: {
    // No tolerance: a pixel that moved is a finding.
    toHaveScreenshot: { maxDiffPixels: 0, threshold: 0, animations: 'disabled' },
  },
  use: { baseURL: ORIGIN, trace: 'on-first-retry' },
  webServer: { command: 'node visual/serve.mjs storybook-static 6007', url: `${ORIGIN}/index.json`, reuseExistingServer: !process.env.CI },
  projects: [
    viewport('phone-320', 320, 568),
    viewport('tablet-744', 744, 1133),
    viewport('tablet-1024', 1024, 768),
    viewport('desktop-1440', 1440, 900),
    // The light theme at one width: it changes colors, not layout.
    viewport('tablet-1024-light', 1024, 768, 'light'),
    // Bugs that only WebKit has. Tag a test with @safari and it also runs here, with baselines of its own.
    { name: 'safari-webkit', grep: /@safari/, use: { ...devices['Desktop Safari'], colorScheme: 'dark' } },
  ],
})
