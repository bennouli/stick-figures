import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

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
        name: 'Stick Figures – Drum Practice',
        short_name: 'Stick Figures',
        description: 'Metronom, Übungen und Aufnahmen zum Schlagzeugüben',
        lang: 'de',
        // The bg token (zinc-950); the manifest needs a literal color.
        theme_color: '#09090b',
        background_color: '#09090b',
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
          exclude: [...configDefaults.exclude, 'worker/**'],
        },
      },
      './vitest.worker.config.ts',
    ],
  },
})
