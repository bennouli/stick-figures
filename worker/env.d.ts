// What Cloudflare hands the Worker: the bindings of wrangler.jsonc. A binding added there is added here.
declare namespace Cloudflare {
  interface Env {
    /** The built app's static files. */
    ASSETS: Pick<Fetcher, 'fetch'>
    /** Accounts and what they sync. A preview has it only if wrangler.jsonc lists it under `previews`. */
    DB?: D1Database
    /** Cloudflare's Email Service. A preview has none; a Worker without it logs sign-in codes instead. */
    EMAIL?: SendEmail
  }

  /** Lets `exports` of `cloudflare:workers` know the Worker's own exports, for the tests that call it. */
  interface GlobalProps {
    mainModule: typeof import('./index')
  }
}
