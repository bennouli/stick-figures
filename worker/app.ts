import { type Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { createMiddleware } from 'hono/factory'
import { type ErrorCode, MAX_PUSH_BYTES, parsePullQuery, parsePushBody } from '../src/sync/protocol'
import { accountRoutesOnly, MAX_ACCOUNT_REQUEST_BYTES, SIGN_OUT } from './accountRoutes'
import { type Accounts, createAccounts } from './auth'
import { errorAnswer } from './errors'
import { ownPagesOnly, servedHostsOnly } from './origin'
import { type Surroundings, surroundings } from './surroundings'
import { pull, push } from './sync'

/** Whose account a request comes from, once `signedIn` has let it through, and the database its rows are in. */
interface SignedIn {
  Variables: { user: string; database: D1Database }
}

/**
 * What an error inside the Worker is answered with (rule S1), and what the log is told of it: the request
 * that failed and the kind of failure. Never the query, and from a deployed Worker never the failure's own
 * words: either can repeat what the request held, such as an address, a code or a cookie.
 */
function serverError(c: Context, failure: string) {
  console.error(`${c.req.method} ${c.req.path} failed: ${failure}`)
  return errorAnswer('server-error')
}

/**
 * What the log is told of an error: its kind. On a developer's machine also its own words, where the log is
 * the developer's own terminal and the words are what tells them what to fix, such as a host that is missing
 * from AUTH_LOCAL_HOSTS.
 */
function kindOf(error: Error, where: Surroundings): string {
  return where.local ? `${error.name}: ${error.message}` : error.name
}

/**
 * Lets a request through only if its session cookie is a signed-in user's, and tells the route whose.
 *
 * Such a request is a use of the session (rule A6). Once a day Better Auth extends the session and gives its
 * cookie anew, for another 90 days. The answer has to carry that cookie, or the browser drops the old one 90
 * days after signing in, however long the session itself still lasts. It is put on when the route has
 * answered, so it is there whatever the answer is, also when the request is refused or has failed.
 */
function signedIn(accounts: Accounts) {
  return createMiddleware<SignedIn>(async (c, next) => {
    const { headers, response: session } = await accounts.auth.api.getSession({ headers: c.req.raw.headers, returnHeaders: true })
    if (!session) return errorAnswer('not-signed-in')
    c.set('user', session.user.id)
    c.set('database', accounts.database)
    await next()
    for (const cookie of headers.getSetCookie()) c.header('set-cookie', cookie, { append: true })
  })
}

/**
 * Whether the session that a request names is there. Better Auth says that a browser is signed out also when it
 * could not delete the session, and takes the cookie from it. The session would then go on although the user was
 * told that it has ended. So signing out is looked at again (rule A12): while the session is there, or if that
 * cannot be said, it has failed, and the browser keeps its cookie and can ask again. Looking is no use of the
 * session: it does not renew it (rule A6).
 */
async function isSignedIn({ auth }: Accounts, c: Context): Promise<boolean> {
  return (await auth.api.getSession({ headers: c.req.raw.headers, query: { disableRefresh: true } })) !== null
}

/**
 * Refuses a request whose body is larger than `bytes`, before anything has looked at it: a body that says it
 * is larger is not read at all, one that does not say is given up when it runs over.
 */
const noLargerThan = (bytes: number, refusal: ErrorCode) => bodyLimit({ maxSize: bytes, onError: () => errorAnswer(refusal) })

/**
 * Refuses a request of an account that has made more than its share lately (rule S13), before its body is read. A
 * Worker without the binding does not count. The limits that always hold are in the database (worker/sync.ts).
 */
function notTooOften(limit: RateLimit | undefined) {
  return createMiddleware<SignedIn>(async (c, next) => {
    const allowed = !limit || (await limit.limit({ key: c.var.user })).success
    return allowed ? next() : errorAnswer('too-many')
  })
}

/**
 * Says of every answer, errors too, that nothing on the way may keep it (rule S1): it is about one account, or about
 * how things are just now.
 */
const neverStored = createMiddleware(async (c, next) => {
  await next()
  c.header('cache-control', 'no-store')
})

/** The routes of a Worker that has accounts: Better Auth's, and sync. */
function addAccountRoutes(app: Hono, accounts: Accounts, limit: RateLimit | undefined) {
  // Better Auth's own routes, as far as the app uses them: asking for a sign-in code, entering it, the
  // session, signing out, deleting the account. Some of its failures it answers itself, in its own words.
  // To whoever asked they are an error inside the Worker too.
  app.all('/api/auth/*', accountRoutesOnly, noLargerThan(MAX_ACCOUNT_REQUEST_BYTES, 'too-large'), async (c) => {
    const answer = await accounts.auth.handler(c.req.raw)
    if (answer.status >= 500) return serverError(c, `Better Auth answered ${answer.status}`)
    if (answer.ok && c.req.path === SIGN_OUT && (await isSignedIn(accounts, c))) return serverError(c, 'the session is still there')
    return answer
  })
  // Sync (rules S6 to S18). Every request names the account its device is connected to. A device that has
  // been signed in to another account since is told so, and nothing is done for it (rule S18).
  // A push is read only for someone who is signed in, and only as far as the largest push goes (rule S13).
  app.post('/api/sync', signedIn(accounts), notTooOften(limit), noLargerThan(MAX_PUSH_BYTES, 'bad-request'), async (c) => {
    // A body that is no JSON is read as nothing, which is no push either.
    const body = parsePushBody(await c.req.json<unknown>().catch(() => undefined))
    if (!body.ok) return errorAnswer('bad-request')
    if (body.value.account !== c.var.user) return errorAnswer('wrong-account')
    const answers = await push(c.var.database, c.var.user, body.value.mutations, Date.now())
    return answers === 'too-many' ? errorAnswer(answers) : c.json(answers)
  })
  app.get('/api/sync', signedIn(accounts), notTooOften(limit), async (c) => {
    const query = parsePullQuery(c.req.query())
    if (!query.ok) return errorAnswer('bad-request')
    if (query.value.account !== c.var.user) return errorAnswer('wrong-account')
    return c.json(await pull(c.var.database, c.var.user, query.value.since))
  })
}

/**
 * The server: everything under /api/. Any other path is one of the app's static files.
 *
 * Built from the Worker's bindings, so that the app keeps working whatever is missing among them: without a
 * secret, a database or a way to get a code to anyone, only the account routes and sync say no.
 */
export function createApp(env: Cloudflare.Env): Hono {
  const where = surroundings(env)
  const accounts = createAccounts(env, where)
  const app = new Hono()

  app.use('/api/*', neverStored)
  app.get('/api/health', (c) => c.json({ ok: true }))
  // Without accounts there is nothing to keep from anyone, so that is said under every host and to every page: a
  // preview has none, and the app on it says that signing in is not available (rules S3 and C2).
  // A local Worker lets a host it was not told of through to Better Auth, which fails with a line that names it.
  if (!accounts) {
    app.all('/api/auth/*', () => errorAnswer('auth-not-configured'))
    app.all('/api/sync', () => errorAnswer('auth-not-configured'))
  } else if (!where.local) app.use('/api/*', servedHostsOnly(where.hosts))
  app.use('/api/*', ownPagesOnly(where.hosts))
  if (accounts) addAccountRoutes(app, accounts, env.SYNC_LIMIT)
  app.all('/api/*', () => errorAnswer('not-found'))
  app.all('*', (c) => env.ASSETS.fetch(c.req.raw))
  app.onError((error, c) => serverError(c, kindOf(error, where)))

  return app
}
