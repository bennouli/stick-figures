import type { VitePWAOptions } from 'vite-plugin-pwa'

/**
 * The app as one that can be installed: its manifest, and the service worker that serves it without a network.
 * Here and not in vite.config.ts so that a test can read it (__tests__/pwa.config.test.ts).
 */
export const pwaOptions = {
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
    // Cloudflare serves its own pages under /cdn-cgi/ (security checks, trace), and the Worker answers
    // /api/. Navigations there must reach the network, not the cached app (rule S2).
    navigateFallbackDenylist: [/^\/cdn-cgi\//, /^\/api\//],
    maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
  },
} satisfies Partial<VitePWAOptions>
