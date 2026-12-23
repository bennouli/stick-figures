import { expect, test } from 'vitest'
import { pwaOptions } from '../pwa.config.ts'

/**
 * Whether the service worker lets a navigation to `path` through to the network, and does not answer it with
 * the cached app. Workbox holds each pattern of the denylist against the path with its query.
 */
const goesToTheNetwork = (path: string): boolean => pwaOptions.workbox.navigateFallbackDenylist.some((past) => past.test(path))

test('S2: a navigation to a path under /api/ goes past the service worker to the network', () => {
  const paths = ['/api/health', '/api/auth/get-session', '/api/sync?account=a1&since=4', '/api/']

  expect(paths.filter(goesToTheNetwork)).toEqual(paths)
})

test('S2: a navigation to a path of the app stays with the service worker, also one that only looks like /api/', () => {
  expect(['/', '/exercises', '/routines/7', '/api', '/apiary', '/exercises/api/1'].filter(goesToTheNetwork)).toEqual([])
})

test('a navigation to one of Cloudflare’s own pages under /cdn-cgi/ goes to the network too', () => {
  expect(goesToTheNetwork('/cdn-cgi/trace')).toBe(true)
})
