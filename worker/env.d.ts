// What Cloudflare hands the Worker: the bindings of wrangler.jsonc. A binding added there is added here.
declare namespace Cloudflare {
  interface Env {
    /** The built app's static files. */
    ASSETS: Pick<Fetcher, 'fetch'>
    /** Accounts and what they sync. A preview has it only if wrangler.jsonc lists it under `previews`. */
    DB?: D1Database
    /** Cloudflare's Email Service. A preview has none; a Worker without it logs sign-in codes instead. */
    EMAIL?: SendEmail
    /**
     * Signs the session cookies. A secret, so not in wrangler.jsonc: `wrangler secret put` on Cloudflare,
     * .dev.vars for the dev server. While it is missing, accounts are switched off.
     */
    BETTER_AUTH_SECRET?: string
    /**
     * Only in .dev.vars. The hosts the dev server is opened on, separated by commas (`*` for any run of
     * characters). With it the server answers on these alone, over plain http.
     */
    AUTH_LOCAL_HOSTS?: string
  }

  /** Lets `exports` of `cloudflare:workers` know the Worker's own exports, for the tests that call it. */
  interface GlobalProps {
    mainModule: typeof import('./index')
  }
}
