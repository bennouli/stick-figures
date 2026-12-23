import { env, exports } from 'cloudflare:workers'
import { expect, test } from 'vitest'
import { createApp } from '../app'

test('the health check says the server is up', async () => {
  const response = await exports.default.fetch(new Request('https://www.stickfigures.online/api/health'))

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ ok: true })
})

test('an unknown path under /api is not found, as JSON', async () => {
  const response = await exports.default.fetch(new Request('https://www.stickfigures.online/api/nothing-here'))

  expect(response.status).toBe(404)
  expect(await response.json()).toEqual({ error: 'not-found' })
})

test('a path outside /api is answered from the app\'s static files', async () => {
  const assets = { fetch: async (request: Request) => new Response(`the file for ${new URL(request.url).pathname}`) }
  const app = createApp({ ...env, ASSETS: assets })

  const response = await app.fetch(new Request('https://www.stickfigures.online/sw.js'))

  expect(await response.text()).toBe('the file for /sw.js')
})
