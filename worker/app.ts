import { Hono } from 'hono'

/** The server: everything under /api/. Any other path is one of the app's static files. */
export function createApp(env: Cloudflare.Env): Hono {
  const app = new Hono()

  app.get('/api/health', (c) => c.json({ ok: true }))
  app.all('/api/*', (c) => c.json({ error: 'not-found' }, 404))
  app.all('*', (c) => env.ASSETS.fetch(c.req.raw))

  return app
}
