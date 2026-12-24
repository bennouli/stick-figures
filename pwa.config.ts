import type { VitePWAOptions } from 'vite-plugin-pwa'
import { APP_NAME } from './src/appName.ts'

/**
 * The app as one that can be installed: its manifest, and the service worker that serves it without a network.
 * Here and not in vite.config.ts so that a test can read it (__tests__/pwa.config.test.ts).
 */
export const pwaOptions = {
  registerType: 'autoUpdate',
  includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
  manifest: {
    name: `${APP_NAME} – Drum Practice`,
    short_name: APP_NAME,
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
    // zip: the built-in sound set (src/sounds/files)
    globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,zip}'],
    // alphaTab's worker is unused (useWorkers: false)
    globIgnores: ['**/alphaTab.worker-*'],
    // Cloudflare serves its own pages under /cdn-cgi/ (security checks, trace), and the Worker answers
    // /api/. Navigations there must reach the network, not the cached app (rule S2).
    navigateFallbackDenylist: [/^\/cdn-cgi\//, /^\/api\//],
    maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
  },
} satisfies Partial<VitePWAOptions>
