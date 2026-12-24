import { fileURLToPath } from 'node:url'
import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { configDefaults } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import { pwaOptions } from './pwa.config.ts'

// https://vite.dev/config/
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [
    react(),
    tailwindcss(),
    // Runs and builds the Worker (wrangler.jsonc, worker/) beside the app. Not under Vitest: the Worker's tests
    // bring their own runtime (vitest.worker.config.ts), and the app's tests have no use for one.
    ...(process.env.VITEST ? [] : [cloudflare()]),
    // The service worker and the manifest belong to the app. Left alone, the plugin also writes
    // registerSW.js and the manifest into the Worker's build, which would upload them as Worker code.
    ...VitePWA(pwaOptions).map((plugin): Plugin => ({ ...plugin, applyToEnvironment: (environment) => environment.name === 'client' })),
  ],
  test: {
    projects: [
      {
        // The app's tests: React components and modules, in jsdom, with this file's plugins and aliases.
        extends: true,
        test: {
          name: 'app',
          environment: 'jsdom',
          // Lets Testing Library unmount rendered trees after each test on its own.
          globals: true,
          setupFiles: ['src/test/setup.ts'],
          // The Worker's tests are a project of their own; visual/ and sound/ hold Playwright tests (npm run test:visual, test:sound).
          exclude: [...configDefaults.exclude, 'worker/**', 'visual/**', 'sound/**'],
        },
      },
      './vitest.worker.config.ts',
    ],
  },
})
