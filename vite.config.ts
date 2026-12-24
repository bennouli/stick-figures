import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { configDefaults } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Gruv – Drum Practice',
        short_name: 'Gruv',
        description: 'Metronom, Übungen und Aufnahmen zum Schlagzeugüben',
        lang: 'de',
        // The dark theme's bg token (mist-950); the manifest needs a literal color and takes only one.
        theme_color: '#0d0c13',
        background_color: '#0d0c13',
        display: 'standalone',
        orientation: 'any',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // alphaTab's worker is unused (useWorkers: false)
        globIgnores: ['**/alphaTab.worker-*'],
        // Cloudflare serves its own pages under /cdn-cgi/ (security checks, trace).
        // Navigations there must reach the network, not the cached app.
        navigateFallbackDenylist: [/^\/cdn-cgi\//],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    // Lets Testing Library unmount rendered trees after each test on its own.
    globals: true,
    // The Playwright screenshot tests (npm run test:visual).
    exclude: [...configDefaults.exclude, 'visual/**'],
    setupFiles: ['src/test/setup.ts'],
  },
})
