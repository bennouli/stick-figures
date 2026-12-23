import { type Context, Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { type Auth, createAuth } from './auth'
import { ownPagesOnly } from './origin'
import { surroundings } from './surroundings'

/** Who a request comes from, once `signedIn` has let it through. */
interface SignedIn {
  Variables: { user: { id: string; email: string } }
}

/** What every route that has to do with accounts answers while accounts are not set up. */
const notConfigured = (c: Context) => c.json({ error: 'auth-not-configured' }, 503)

/** Lets a request through only if its session cookie is a signed-in user's, and tells the route whose. */
function signedIn(auth: Auth | null) {
  return createMiddleware<SignedIn>(async (c, next) => {
    if (!auth) return notConfigured(c)
    const session = await auth.api.getSession({ headers: c.req.raw.headers })
    if (!session) return c.json({ error: 'not-signed-in' }, 401)
    c.set('user', { id: session.user.id, email: session.user.email })
    await next()
  })
}

/**
 * The server: everything under /api/. Any other path is one of the app's static files.
 *
 * Built from the Worker's bindings, so that the app keeps working whatever is missing among them: without a
 * secret or a database only the account routes say no.
 */
export function createApp(env: Cloudflare.Env): Hono {
  const where = surroundings(env)
  const auth = createAuth(env, where)
  const app = new Hono()

  app.use('/api/*', ownPagesOnly(where.hosts))
  app.get('/api/health', (c) => c.json({ ok: true }))
  // Better Auth's own routes: asking for a sign-in code, entering it, the session, signing out.
  app.all('/api/auth/*', (c) => (auth ? auth.handler(c.req.raw) : notConfigured(c)))
  app.get('/api/me', signedIn(auth), (c) => c.json(c.var.user))
  app.all('/api/*', (c) => c.json({ error: 'not-found' }, 404))
  app.all('*', (c) => env.ASSETS.fetch(c.req.raw))

  return app
}
