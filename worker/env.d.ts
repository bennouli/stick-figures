// What Cloudflare hands the Worker: the bindings of wrangler.jsonc. A binding added there is added here.
declare namespace Cloudflare {
  interface Env {
    /** The built app's static files. */
    ASSETS: Pick<Fetcher, 'fetch'>
    /** Accounts and what they sync. A preview has none, and so no accounts. */
    DB?: D1Database
    /** Sends mail. A deployed Worker without it has no sign-in; it never logs a code instead. */
    EMAIL?: SendEmail
    /** Counts the sync requests of each account (rule S13). Without it they are not counted. */
    SYNC_LIMIT?: RateLimit
    /**
     * Signs the session cookies. A secret, so never in the repo; the dev server reads it from .dev.vars.
     * While it is missing, accounts are switched off.
     */
    BETTER_AUTH_SECRET?: string
    /**
     * Only in .dev.vars: says that the Worker runs on a developer's machine. The hosts the dev server is
     * opened on, separated by commas, each a loopback or private-network host. With it the server answers on
     * these alone, over plain http, and writes sign-in codes to the terminal. With any other host in it, it
     * counts for nothing (worker/surroundings.ts).
     */
    AUTH_LOCAL_HOSTS?: string
  }

  /** Lets `exports` of `cloudflare:workers` know the Worker's own exports, for the tests that call it. */
  interface GlobalProps {
    mainModule: typeof import('./index')
  }
}
