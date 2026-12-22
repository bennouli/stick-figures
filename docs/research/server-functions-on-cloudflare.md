# Server functions on Cloudflare for a React app

Research ticket. Facts only, no recommendation. Every source was fetched on **2026-12-22**; that is the "date checked" for every claim below.

How to read the citations:

- Text in "quotes" is copied from the cited page.
- **(table)** marks a number read from a table on the cited page.
- **(source code)** marks something read from a public repository or npm registry metadata, not from documentation.
- **(inference)** marks a conclusion drawn from the cited facts that no source states outright.

Claims marked **[checked raw]** were read from the raw page text by the author of this file. The rest came through a page-summarising fetch tool, which can shorten quotes; see "Not verified" for what that means.

## Where the repo stands today

- `vite.config.ts` uses `vite-plugin-pwa` with `registerType: 'autoUpdate'` and a `workbox` block that precaches `**/*.{js,css,html,svg,png,ico,woff2}`. It sets no `navigateFallbackDenylist`.
- `vercel.json` rewrites every path that does not start with `assets/` or `_vercel/` to `/index.html`.
- `package.json` has `vite ^8.4.3`, `vite-plugin-pwa ^2.0.0`, `react-router ^8.5.5`, and `@vercel/analytics`. There is no server code and no `wrangler` or Cloudflare dependency.

## 1. Deploying a Vite single-page app with server functions

### Which product Cloudflare recommends

- Workers, not Pages, for new projects. "If you are starting a new project, use Workers instead of Pages. Pages continues to work, but new features and optimizations are focused on Workers." — `https://developers.cloudflare.com/workers/best-practices/workers-best-practices/`
- The Pages landing page says the same: "For new static sites and full-stack applications, start with [Cloudflare Workers]". A migration guide exists at `https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/`. — `https://developers.cloudflare.com/pages/`
- Static files are served by "Workers static assets": one Worker has a script (`main`) and an assets directory. — `https://developers.cloudflare.com/workers/static-assets/`

### The Cloudflare Vite plugin now has two tracks

- npm dist-tags for `@cloudflare/vite-plugin`: `latest` = 2.2.2 (published 2026-12-21), `latest-1` = 1.72.3 (published 2026-12-17). **(source code, [checked raw])** — `https://registry.npmjs.org/@cloudflare/vite-plugin`
- Peer ranges: 2.2.2 needs `vite: ^7.0.0 || ^8.0.0`; 1.72.3 needs `vite: ^6.1.0 || ^7.0.0 || ^8.0.0` and `wrangler: ^4.175.0`. Both accept Vite 8. **(source code, [checked raw])** — same URL
- Version 1 "Loads `wrangler.jsonc`, `wrangler.json`, or `wrangler.toml`" and "Deploys with `wrangler deploy`". Version 2 "Loads `cloudflare.config.ts`" and "Deploys with `cf deploy`". **(table, [checked raw])** — `https://developers.cloudflare.com/workers/vite-plugin/v2-beta/`
- "Wrangler cannot deploy applications built with Vite plugin v2. Wrangler is also no longer a runtime or peer dependency of the plugin." **[checked raw]** — same page
- Build output: version 1 "Writes per-Worker deployment output under `dist` by default"; version 2 "Always writes structured Build Output to `.cloudflare/output`". **(table, [checked raw])** — same page
- In version 1, "The `dist` directory will contain your client build output in the `client` subdirectory and your Worker code alongside the output `wrangler.json` configuration file." — `https://developers.cloudflare.com/workers/vite-plugin/tutorial/`
- The page's URL slug is `v2-beta` although 2.x carries the `latest` tag on npm. **[checked raw]**

### Client-side routes fall back to `index.html`, `/api` goes to the Worker

- Version 1 (Wrangler config), as documented:

  ```jsonc
  "main": "./src/index.ts",
  "assets": {
    "not_found_handling": "single-page-application",
    "binding": "ASSETS",
    "run_worker_first": ["/api/*", "!/api/docs/*"]
  }
  ```

  It needs "Wrangler v4.20.0 and above" or "Cloudflare Vite plugin v1.7.0 and above". — `https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/`
- "The `directory` field is not used when configuring assets with Vite." — `https://developers.cloudflare.com/workers/vite-plugin/tutorial/`
- Version 2 uses the same settings in camelCase inside `cloudflare.config.ts`: `assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/api/*", "/ws"] }`. — `https://developers.cloudflare.com/workers/vite-plugin/existing-worker/`
- Fallback: "When an incoming request does not match a file in the `assets.directory`, Workers will serve the contents of the `/index.html` file with a `200 OK` status." — single-page-application page
- By default, browser navigations do not reach the Worker. With `main`, `not_found_handling` and a compatibility date of `2025-04-01` or later, "*navigation requests* will not invoke the Worker script. A *navigation request* is a request made with the `Sec-Fetch-Mode: navigate` header". **[checked raw]** — same page
- Consequence stated by Cloudflare: "if you navigate to `/api/date` in your browser, you will be served an HTML file." This can be turned off with the `assets_navigation_has_no_effect` compatibility flag. **[checked raw]** — same page
- A `run_worker_first` pattern list changes that: "This approach disables the automatic `Sec-Fetch-Mode: navigate` detection and gives you explicit control over which requests should be handled by your Worker script vs served as static assets." **[checked raw]** — same page
- Pattern rules: "Negative patterns have precedence over non-negative patterns."; "you can specify at most 100 entries". — `https://developers.cloudflare.com/workers/static-assets/binding/`. "`/api/*` does not match bare `/api`". — `https://developers.cloudflare.com/workers/vite-plugin/existing-worker/`

### Billing of static files

- "Requests to static assets are free and unlimited. Requests to the Worker script (for example, in the case of SSR content) are billed according to Workers pricing." and "There is no additional cost for storing Assets." — `https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/`
- On the Free plan, paths in `run_worker_first` stop working when the daily quota is used up: "these requests will receive a 429 (Too Many Requests) response instead of falling back to static asset serving." — same page
- Exception: "When [Workers Caching] is enabled, requests served from the Worker's cache are billed at the same per-request rate as requests that invoke the Worker. This includes requests to [static assets]". **[checked raw]** — `https://developers.cloudflare.com/workers/platform/pricing/`
- Limits: 20,000 static asset files per Worker version on Free, 100,000 on Paid; 25 MiB per file on both. **(table, [checked raw])** — `https://developers.cloudflare.com/workers/platform/limits/`
- Range requests against static assets are not honoured: "Workers returns `200 OK` with the full file instead of `206 Partial Content`". — billing-and-limitations page

### Caching headers and the service worker file

- Every static asset gets the same default: "**`Cache-Control: public, max-age=0, must-revalidate`** Cloudflare sends this header when the request has no `Authorization` or `Range` header." plus an `ETag` whose "value is a hash of the static asset file". **[checked raw]** — `https://developers.cloudflare.com/workers/static-assets/headers/`
- The page lists no per-file exceptions, so `sw.js`, `index.html`, `manifest.webmanifest` and the hashed `/assets/*` files all get that default. **(inference)**
- A `_headers` file overrides this: "Headers defined in the `_headers` file override what Cloudflare ordinarily sends." The page's long-cache example is `Cache-Control: public, max-age=31556952, immutable`. **[checked raw]** — same page
- `_headers` does not touch Worker responses: "Custom headers defined in the `_headers` file are not applied to responses generated by your Worker code, even if the request URL matches a rule defined in `_headers`." **[checked raw]** — same page
- Repeated headers are joined, not replaced: "If a header is applied twice in the `_headers` file, the values are joined with a comma separator." The page says to detach first with `! Cache-Control`. — same page
- Limits: "You may define up to 100 header rules. Each line in the `_headers` file has a 2,000 character limit." — same page. `_redirects`: "limited to 2,000 static redirects and 100 dynamic redirects". — `https://developers.cloudflare.com/workers/static-assets/redirects/`
- With the Vite plugin, both files are "supported at build, preview and deploy time by adding `_headers` and `_redirects` files to your [`public` directory]". — `https://developers.cloudflare.com/workers/vite-plugin/reference/static-assets/`
- `Content-Type` is derived from the file extension. — headers page
- `html_handling` defaults to `auto-trailing-slash`, under which `/file.html` gets "307 to /file" and `/folder/index.html` gets "307 to /folder". **(table)** — `https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/`
- During a deploy, HTML and assets can come from different versions: "Serving HTML from one version does not keep later requests on that version." — `https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/`

### What affects `vite-plugin-pwa`

- Its deployment guide: "Double check that **you do not** have caching features enabled, especially `immutable`, on locations like:" `/`, `/sw.js`, `/index.html`, `/manifest.webmanifest`. It also asks to "serve `manifest.webmanifest` with `application/manifest+json` mime type". The guide has sections for Netlify, AWS Amplify, Vercel, NGINX and Apache, none for Cloudflare. — `https://vite-pwa-org.netlify.app/deployment/`
- The plugin's default Workbox options include `navigateFallback: 'index.html'`. **(source code)** — `https://github.com/vite-pwa/vite-plugin-pwa/blob/main/src/options.ts`
- Workbox on that option: "If specified, all [navigation requests] for URLs that aren't precached will be fulfilled with the HTML at the URL". — `https://developer.chrome.com/docs/workbox/modules/workbox-build`
- So in a browser the service worker already controls, a top-level navigation to `/api/...` (an OAuth callback, a link that redirects to a signed URL) is answered with the precached `index.html` before any request reaches Cloudflare. `fetch()` calls are not affected (`NavigationRoute` only matches `request.mode === 'navigate'`). **(inference from the two facts above and source code)** — `https://github.com/GoogleChrome/workbox/blob/v7/packages/workbox-routing/src/NavigationRoute.ts`
- The documented exclusion: "you just need to add those routes using a `regex` list to the `navigateFallbackDenylist` option of `workbox`", example `navigateFallbackDenylist: [/^\/backoffice/]`. — `https://vite-pwa-org.netlify.app/workbox/generate-sw`
- The plugin writes `sw.js` to `viteConfig.build.outDir || 'dist'` and has its own `outDir` option. **(source code)** — `options.ts` as above
- `vite-plugin-pwa` latest is 2.0.0; its peer range includes `vite ^8.0.0`. **(source code)** — `https://registry.npmjs.org/vite-plugin-pwa`
- One open issue touches multi-environment builds: "Service worker generated once per build environment when builder.sharedConfigBuild is true (Vite 8 / Nitro)" (open, 2026-07-28). — `https://github.com/vite-pwa/vite-plugin-pwa/issues/940`

## 2. How far Workers are from Node

### `nodejs_compat`

- "For compatibility dates of `2026-08-04` or later, Workers enables both `nodejs_compat` and `nodejs_compat_v2` by default." Before that date the flag has to be added. — `https://developers.cloudflare.com/workers/runtime-apis/nodejs/`
- Listed as supported: assert, AsyncLocalStorage, buffer, crypto, diagnostics_channel, events, fs, http, https, net, path, process, stream, string_decoder, timers, url, util, zlib. Listed as partial: console, dns, module, os, perf_hooks, test, tls. **(table)** — same page
- Non-functional stubs: http2, vm, cluster, domain, trace_events, wasi, dgram, inspector, sqlite, child_process, readline, repl, tty, v8, worker_threads. "A stub can be imported or required, but does not provide a working implementation of the underlying Node.js API." **(table)** — same page
- `node:crypto`: "All `node:crypto` APIs are fully supported in Workers with the following exceptions:" — among them "`argon2` and `argon2Sync` are not supported." scrypt and pbkdf2 are not on the exception list. — `https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/`

### Limits (Workers Free | Workers Paid)

All **(table, [checked raw])** from `https://developers.cloudflare.com/workers/platform/limits/`:

| Limit | Free | Paid |
| --- | --- | --- |
| Requests | 100,000/day | No limit |
| CPU time per HTTP request | 10 ms | 5 min (default: 30 seconds) |
| Memory per isolate | 128 MB | 128 MB |
| Worker size (uncompressed) | 64 MiB | 64 MiB |
| Worker startup time | 1 second | 1 second |
| Subrequests per invocation | 50 | 10,000 (up to 10M) |
| Environment variables | 64/Worker, 5 KB each | 128/Worker, 5 KB each |
| Number of Workers | 100 | 500 |
| Cron Triggers per account | 5 | 1,000 |

- "There is no compressed size limit. Only the uncompressed bundle size counts." **[checked raw]** — same page
- "There is no hard limit on duration for HTTP-triggered Workers." **[checked raw]** — same page
- "Accounts on the Workers Free plan have a daily request limit of 100,000 requests, resetting at midnight UTC. When a Worker exceeds this limit, Cloudflare returns **Error 1027**." **[checked raw]** — same page
- Request body size depends on the domain's Cloudflare plan, not the Workers plan: 100 MB on Free. **(table, [checked raw])** — same page

### Price of Workers Paid

- "a minimum charge of $5 USD per month for an account". It covers "Workers, Pages Functions, Workers KV, Hyperdrive, and Durable Objects usage". **[checked raw]** — `https://developers.cloudflare.com/workers/platform/pricing/`
- Included: "10 million included per month +$0.30 per additional million" requests and "30 million CPU milliseconds included per month +$0.02 per additional million CPU milliseconds". No charge for duration. **(table, [checked raw])** — same page

### Do password hashing and token signing fit

- "CPU time measures how long the CPU spends executing your Worker code. Waiting on network requests (such as `fetch()` calls, KV reads, or database queries) does **not** count toward CPU time." **[checked raw]** — limits page
- Cloudflare's own figures: "The average Worker uses approximately 2.2 ms per request. Heavier workloads that handle authentication, server-side rendering, or parse large payloads typically use 10-20 ms." **[checked raw]** — limits page
- Exceeding the limit: "Cloudflare returns [Error 1102] to the client with the message `Worker exceeded resource limits`". **[checked raw]** — limits page
- Enforcement has some slack: the limit "has some built-in flexibility to allow for cases where your Worker infrequently runs over the configured limit." and "If your Worker starts hitting the limit consistently, its execution will be terminated according to the limit configured." — limits page
- After an upgrade, old versions keep the old CPU limit: "Versions deployed before you upgrade from Workers Free to Workers Paid do not automatically receive the Workers Paid default". **[checked raw]** — limits page
- Web Crypto in Workers supports HMAC, ECDSA, Ed25519, RSASSA-PKCS1-v1_5 and RSA-PSS for sign/verify, and PBKDF2 and HKDF for key derivation. **(table)** — `https://developers.cloudflare.com/workers/runtime-apis/web-crypto/`
- The runtime caps PBKDF2 iterations and scrypt cost; the error strings are `"Pbkdf2 failed: iteration counts above ", max, " are not supported"` and `"Scrypt failed: cost exceeds maximum (", max, ")."`. The numeric caps are not in that file. **(source code)** — `https://github.com/cloudflare/workerd/blob/main/src/workerd/api/crypto/impl.c++`

## 3. Auth libraries in a Worker

### Better Auth

- It documents Cloudflare Workers in its own guide. The guide says it needs `node:crypto` and AsyncLocalStorage, so `nodejs_compat` must be set for compatibility dates before 2026-08-04. — `https://www.better-auth.com/docs/guides/cloudflare`
- Latest stable release is v1.7.31; v1.8.0 is in beta. Licence is MIT. — `https://github.com/better-auth/better-auth/releases`
- "The Better Auth framework is free and open source." The hosted "Infrastructure" product is optional: Starter $0, Pro $20/month. — `https://www.better-auth.com/pricing`
- Default password hash is scrypt: "OWASP recommends using `scrypt` if `argon2id` is not available." A custom function can be set through `emailAndPassword.password.hash` and `.verify`. — `https://www.better-auth.com/docs/authentication/email-password`
- Parameters in the source: N=16384, r=16, p=1, dkLen=64. **(source code)** — `https://github.com/better-auth/utils/blob/main/src/password.node.ts` **[checked raw]**
- Which implementation runs: a source comment reads "Node.js / Bun / Deno → `node:crypto scrypt` (libuv thread pool, non-blocking)" and "Unsupported runtimes → `@noble/hashes scrypt` (pure JS fallback)". `@better-auth/utils` 0.5.3 has a `workerd` export condition for `./password` that points at the `node:crypto` build. **(source code)** — `https://github.com/better-auth/better-auth/blob/main/packages/better-auth/src/crypto/password.ts` (comment **[checked raw]**)
- Known problem, now closed: issue #8860 "bug: email/password sign-up exceeds CPU time limit on Cloudflare Workers" (opened 2026-03-31 on v1.4.18). The reporter named the pure-JS scrypt as the cause, "right on the edge of Workers' CPU budget." Closed by PR #8685, listed in v1.6.0 as "Used non-blocking scrypt for password hashing to avoid blocking the event loop". — `https://github.com/better-auth/better-auth/issues/8860`
- Older maintainer statement, from before that change (2024-12-21): "Cloudflare's CPU time isn't sufficient to hash and verify passwords". — `https://github.com/better-auth/better-auth/issues/969`
- Databases there:
  - D1 binding passed directly (`database: env.DB`) through the built-in Kysely adapter. — `https://www.better-auth.com/docs/concepts/database`
  - "Cloudflare D1 can only be queried through a Cloudflare Worker, so the CLI cannot access it directly." `getMigrations` is offered "In environments where the CLI isn't available (e.g. Cloudflare Workers, serverless functions)". — same page
  - Postgres: the guide says "Workers don't allow I/O across requests," so a module-scope instance cannot hold a `pg` pool, even through Hyperdrive, and it points to a driver that "queries over HTTP". — Cloudflare guide as above
  - Hono's example builds the auth instance per request (`export const auth = (env: CloudflareBindings)`, called as `auth(c.env).handler(c.req.raw)`) with Neon over HTTP and Drizzle. — `https://hono.dev/examples/better-auth-on-cloudflare`
- Workers KV as `secondaryStorage`: the guide says it does not fit because KV "is eventually consistent, cannot expire a key sooner than 60 seconds,". — Cloudflare guide as above
- Rate limiting: "By default, rate limit data is stored in memory, which may not be suitable for many use cases, particularly in serverless environments." On Workers the IP header has to be `cf-connecting-ip`, otherwise "rate limiting falls back to one shared bucket per path." — `https://www.better-auth.com/docs/concepts/rate-limit` and the Cloudflare guide
- Sessions without a database: "If you don't pass a database configuration, Better Auth will automatically enable stateless mode." with the caveat "revoked sessions may remain active on other devices until the cookie cache expires." — `https://www.better-auth.com/docs/concepts/session-management`

### Clerk (brief)

- `@clerk/backend` prerequisite: "Node.js `>=20.9.0` (or later) or any V8 isolates runtime". — `https://github.com/clerk/javascript/blob/main/packages/backend/README.md`
- An official Hono package exists: `import { clerkMiddleware, getAuth } from '@clerk/hono'`. — `https://clerk.com/docs/reference/hono/overview`
- Session verification: `authenticateRequest()`; "It also performs networkless authentication" when `jwtKey` is passed, otherwise it fetches the JWKS. — `https://clerk.com/docs/guides/sessions/manual-jwt-verification`
- Price: the free Hobby plan includes "50,000 per app" monthly retained users; Pro is "$25/mo". — `https://clerk.com/pricing`

### Supabase (brief)

- supabase-js: "We support Cloudflare Workers runtime environments." — `https://github.com/supabase/supabase-js`
- `@supabase/ssr` lists Hono among its frameworks. — `https://supabase.com/docs/guides/auth/server-side/creating-a-client`
- Token check: "If using asymmetric signing key, JWT validation is local and fast and does not involve Auth server." With a symmetric key, `getClaims` "always sends a request to the Auth server". — `https://supabase.com/docs/guides/auth/signing-keys`
- Free plan: "50,000 monthly active users", "Limit of 2 active projects.", "Free projects are paused after 1 week of inactivity." **[checked raw]** — `https://supabase.com/pricing`

## 4. Databases

### Hyperdrive (Postgres from a Worker)

- "Hyperdrive creates a pool of connections to your database that can be reused as your application executes queries against your database." — `https://developers.cloudflare.com/hyperdrive/concepts/how-hyperdrive-works/`
- It is on both plans: "Hyperdrive is included in both the Free and Paid [Workers plans]". Free: "100,000 / day" database queries; Paid: "Unlimited". Over the limit, "further operations of that type will fail with an error." **[checked raw]** — `https://developers.cloudflare.com/workers/platform/pricing/`
- Limits (Free | Paid): 10 | 100 configured databases per account; "\~20 connections" | "up to 1,500 connections" to the origin per configuration; 60 seconds maximum statement duration on both. **(table, [checked raw])** — `https://developers.cloudflare.com/hyperdrive/platform/limits/`
- Drivers: node-postgres "is the recommended driver"; minimum versions `pg` 8.16.3 and `postgres` 3.4.5. "Create a new client instance for each request. Hyperdrive maintains the underlying database connection pool". — `https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/`
- "The Hyperdrive connection pooler operates in transaction mode." — `https://developers.cloudflare.com/hyperdrive/concepts/connection-pooling/`
- Read queries are cached by default for 60 seconds ("`max_age` = 60 seconds (1 minute)"); "does not cache writes." — `https://developers.cloudflare.com/hyperdrive/concepts/query-caching/`
- Local development connects straight to the database: "Hyperdrive's connection pooling and query caching do not take effect." Set `localConnectionString` or the environment variable `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_<BINDING_NAME>`. — `https://developers.cloudflare.com/hyperdrive/configuration/local-development/`
- Without Hyperdrive, a Worker can open TCP sockets with `connect()`, but "a connection must be re-established on every Worker invocation". — `https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/`, `https://developers.cloudflare.com/workers/databases/connecting-to-databases/`

### Neon

- Cloudflare's guidance: with Hyperdrive, "use a driver like node-postgres (pg) or Postgres.js to connect directly to the underlying database" "instead of the Neon serverless driver", using the unpooled connection string. — `https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/neon/`
- Neon's guidance agrees: "Cloudflare Hyperdrive (recommended, included in all Workers plans)." — `https://neon.com/docs/guides/cloudflare-workers`
- The serverless driver (`@neondatabase/serverless`) works without Hyperdrive. Over HTTP, `sql.transaction()` "allows multiple queries to be executed within a single, non-interactive transaction." Over WebSockets, `Pool`/`Client` "provide session and transaction support, as well as node-postgres compatibility." and on Workers "must be connected, used and closed within a single request handler." — `https://neon.com/docs/serverless/serverless-driver`
- Free plan **(table, [checked raw])** — `https://neon.com/docs/introduction/plans`:
  - "100 CU-hours/project/month (enough to run a 0.25 CU compute in a project for 400 hours/month)"
  - "1 GB/project, 20 GB account total" storage
  - 100 projects
  - Scale to zero "After 5 min" (cannot be disabled on Free)
  - History window "6 hours, up to 1 GB of changes"
  - "5 GB per project included" network transfer
- "When a project runs out of its 100 CU-hours, that project's compute is suspended." — same page
- Waking from scale-to-zero: "it reactivates automatically within a few hundred milliseconds." — `https://neon.com/docs/introduction/scale-to-zero`
- Cheapest paid plan (Launch): "Paid plans have no monthly minimum"; "$0.106/CU-hour", "$0.35/GB-month". **[checked raw]** — plans page
- Regions include AWS eu-central-1 (Frankfurt) and eu-west-2 (London). — `https://neon.com/docs/introduction/regions`

### Supabase Postgres

- Cloudflare lists two ways: "Hyperdrive, @supabase/supabase-js". — `https://developers.cloudflare.com/workers/databases/connecting-to-databases/`
- Cloudflare: "When connecting to Supabase from Hyperdrive, you should use the Direct connection connection string" "rather than the pooled connection strings." — `https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/`
- Supabase: "Direct connections are on IPv6, or on IPv4 if the project has the IPv4 add-on." The add-on is "IPv4 add-on (Pro Plan and above)" at "$0.0055 per hour ($4 per month)." — `https://supabase.com/docs/guides/database/connecting-to-postgres`, `https://supabase.com/docs/guides/platform/ipv4-address`
- The two statements above are not reconciled by either vendor; see "Not verified".
- supabase-js talks HTTPS to PostgREST: "The REST API resolves all requests to a single SQL statement". — `https://supabase.com/docs/guides/api`
- Free plan: "500 MB database size", "5 GB egress", paused "after 1 week of inactivity", "Limit of 2 active projects." **[checked raw]** — `https://supabase.com/pricing`
- Backups: "We automatically back up all Pro, Team, and Enterprise Plan projects on a daily basis."; "Database backups are not available for download for Free Plan projects." — `https://supabase.com/docs/guides/platform/backups`, `https://supabase.com/docs/guides/deployment/going-into-prod`
- Pro is "from $25/month". — pricing page

### D1 instead of Postgres

- "D1 is Cloudflare's managed, serverless database with SQLite's SQL semantics." — `https://developers.cloudflare.com/d1/`
- Limits and allowances (Free | Paid), all **(table, [checked raw])** — `https://developers.cloudflare.com/d1/platform/limits/`, `https://developers.cloudflare.com/d1/platform/pricing/`:

| | Free | Paid |
| --- | --- | --- |
| Rows read | 5 million / day | First 25 billion / month included + $0.001 / million rows |
| Rows written | 100,000 / day | First 50 million / month included + $1.00 / million rows |
| Storage | 5 GB (total) | First 5 GB included + $0.75 / GB-mo |
| Maximum database size | 500 MB | 10 GB |
| Databases | 10 | 1,000,000 |
| Queries per Worker invocation | 50 | 1000 |
| Time Travel duration | 7 days | 30 days |

- Same on both plans: SQL statement 100 KB, 100 bound parameters per query, 2 MB per row, 30 seconds per query. **(table, [checked raw])** — limits page
- "Note that the 10 GB limit of a D1 database cannot be further increased." — limits page
- When the Free limit is hit: "you will not be able to run queries against D1." It resets "at 00:00 UTC". — pricing page
- "Each individual D1 database is inherently single-threaded, and processes queries one at a time." — limits page
- No interactive transactions: D1 "rejects SQL transaction control statements such as `BEGIN`, `COMMIT`, `END`, `ROLLBACK`,". A `batch()` is atomic: "If a statement fails or D1 cannot commit the transaction, none of the changes in the batch take effect." — `https://developers.cloudflare.com/d1/sql-api/sql-statements/`, `https://developers.cloudflare.com/d1/worker-api/d1-database/`
- Backups: "Time Travel is D1's approach to backups and point-in-time recovery." Restore "is a *destructive* operation, and overwrites the database in place." "Time Travel does not yet allow you to clone or fork an existing database to a new copy." — `https://developers.cloudflare.com/d1/reference/time-travel/`
- Export: `npx wrangler d1 export <database_name> --remote --output=./database.sql` produces SQL. "A running export will block other database requests." — `https://developers.cloudflare.com/d1/best-practices/import-export-data/`
- Import limits: "You cannot import a raw SQLite database (`.sqlite3` files) directly."; "You cannot import data from a MySQL or PostgreSQL database into D1". — same page
- Location: hints `weur`, `eeur` and others; jurisdictions `eu`, `fedramp`, `us`. "Jurisdictions can only be set on database creation and cannot be added or updated after the database exists." — `https://developers.cloudflare.com/d1/configuration/data-location/`
- Tooling: `wrangler d1 migrations create|list|apply`. — `https://developers.cloudflare.com/d1/reference/migrations/`. "Drizzle ORM fully supports the Cloudflare D1 database and Cloudflare Workers environment." — `https://orm.drizzle.team/docs/connect-cloudflare-d1`
- Outside Workers, a REST query endpoint exists, described as "REST API primarily interacts with the control plane". — `https://developers.cloudflare.com/d1/best-practices/query-d1/`

## 5. Webhooks and private files

### Verifying webhook signatures in a Worker

**Stripe**

- The signature is an HMAC with SHA-256 over timestamp and payload, sent in the `Stripe-Signature` header; "Currently, the only valid live signature scheme is `v1`." "Our libraries have a default tolerance of 5 minutes between the timestamp and the current time." — `https://docs.stripe.com/webhooks`
- "Stripe requires the raw body of the request to perform signature verification." — same page
- `stripe` (stripe-node) has `worker` and `workerd` export conditions and an async verifier, `constructEventAsync(payload, header, secret, tolerance?, cryptoProvider?, receivedAt?)`. **(source code)** — `https://github.com/stripe/stripe-node`
- Cloudflare's example is a 2021 blog post using `Stripe.createSubtleCryptoProvider()`, `Stripe.createFetchHttpClient()`, `await request.text()` and `stripe.webhooks.constructEventAsync(`. — `https://blog.cloudflare.com/announcing-stripe-support-in-workers`
- Hono's example: `const body = await context.req.text()` then `stripe.webhooks.constructEventAsync(body, signature, STRIPE_WEBHOOK_SECRET)`. — `https://hono.dev/examples/stripe-webhook`
- Stripe is a payment processor unless "Managed Payments" is used, where the merchant of record is Stripe. **(table)** — `https://docs.stripe.com/payments/managed-payments`

**Paddle (Billing)**

- Header `Paddle-Signature`, e.g. `ts=1671552777;h1=eb4d…`; verify by building `ts:rawBody`, then "Compute the HMAC of your signed payload using the SHA256 algorithm" and compare with `h1`. — `https://developer.paddle.com/webhooks/signature-verification`
- "The default tolerance between the timestamp and the current time is five seconds." — same page
- Node SDK: since 2.0.0 "`Webhooks.unmarshal` and `Webhooks.isSignatureValid` now returns a promise." and "Added support for edge runtime."; 2.5.1 "Added exports for bun, deno and cloudflare workers". — `https://github.com/PaddleHQ/paddle-node-sdk/blob/main/CHANGELOG.md`
- "As the Merchant of Record for digital product businesses, Paddle manages payments, tax, compliance, and billing". — `https://www.paddle.com/`

**Polar**

- It follows Standard Webhooks: headers `webhook-id`, `webhook-timestamp`, `webhook-signature`; the signature is "`v1,` followed by the base64 HMAC-SHA256 of `{webhook-id}.{webhook-timestamp}.{body}`". — `https://polar.sh/docs/integrate/webhooks/delivery`
- Secret handling depends on when the endpoint's secret was created: "**On or after 8 September 2026, 00:00 UTC:** Standard Webhooks. Pass the `whsec_…` secret to the library as-is." Older secrets must be base64-encoded first. — same page
- Current docs use `import { webhooks } from "@polar-sh/sdk/2026-10";` and `await webhooks.validateEvent(`. — same page
- "`@polar-sh/hono` is deprecated". — `https://polar.sh/docs/integrate/sdk/adapters/hono`
- "A delivery succeeds when your endpoint returns a `2xx` status within **10 seconds**." — delivery page
- "As your MoR, Polar resells your software, so it's Polar's job, not yours, to collect sales tax and VAT". — `https://polar.sh/docs/merchant-of-record/introduction`

### Expiring links to a private R2 object

- The binding cannot sign URLs: "The R2 Workers API binding… cannot generate presigned URLs, so you must sign them with an S3 client. Inside a Worker, you can use [`aws4fetch`]…, a small library built on `fetch` and `SubtleCrypto`, or the [AWS SDK for JavaScript v3]". It needs an R2 API token (Access Key ID and Secret Access Key). — `https://developers.cloudflare.com/r2/api/s3/presigned-urls/`
- Expiry: "Timeout from 1 second to 7 days (604,800 seconds)". — same page
- Domain: "Presigned URLs work with the S3 API domain (`<ACCOUNT_ID>.r2.cloudflarestorage.com`) and cannot be used with custom domains." — same page
- "Treat presigned URLs as bearer tokens. Anyone with the URL can perform the specified operation until it expires." — same page
- On a custom domain the documented alternative is WAF token authentication, which "requires a Cloudflare Pro, Business, or Enterprise plan." — `https://developers.cloudflare.com/waf/custom-rules/use-cases/configure-token-authentication/`
- The other route is to serve the object through the Worker with the binding and check access in code: "This logic lives within your Worker's code, as it is your application's job to determine user privileges." — `https://developers.cloudflare.com/r2/api/workers/workers-api-usage/`
- Range reads through the binding: "`R2GetOptions` accepts a `range` parameter, which can be used to restrict the data returned in `body`." "R2 supports a single byte range." — `https://developers.cloudflare.com/r2/api/workers/workers-api-reference/`
- Tokens can be narrow. The "Object Read only" permission: "Allows the ability to read and list objects in specific buckets." — `https://developers.cloudflare.com/r2/api/tokens/`

### Presigned upload

- Presigned URLs support GET, HEAD, PUT and DELETE; "`POST` (multipart form uploads via HTML forms) is not currently supported." — presigned-urls page
- Content type can be fixed in the signature: "uploads will fail with a `403/SignatureDoesNotMatch` error if the client sends a different `Content-Type`". The page gives no way to cap the upload size. — same page
- Browser uploads need bucket CORS: "While presigned URLs handle authentication, you still need to configure CORS when making requests from a browser." — `https://developers.cloudflare.com/r2/buckets/cors/`
- Uploads sent through the Worker are bound by the request body limit (100 MB on a Free-plan domain). — `https://developers.cloudflare.com/r2/platform/limits/`, `https://developers.cloudflare.com/workers/platform/limits/`

### R2 price

- Free: "10 GB-month / month" storage, "1 million requests / month" Class A, "10 million requests / month" Class B; egress "Free". **(table, [checked raw])** — `https://developers.cloudflare.com/r2/pricing/`
- Above that, Standard storage is "$0.0185 / GB-month", Class A "$4.50 / million requests", Class B "$0.36 / million requests". **(table, [checked raw])** — same page
- The storage rate is rising: "R2 Standard storage pricing is changing from $0.015 / GB-month to $0.0185 / GB-month"; "If your subscription started before January 1, 2027, you keep the $0.015 / GB-month rate until March 15, 2027". — same page
- R2 has to be subscribed to even for free use: "You need a Cloudflare account with an R2 subscription." / "Complete the checkout flow to add an R2 subscription to your account." — `https://developers.cloudflare.com/r2/get-started/`

## 6. Portability with Hono

- Supported runtimes: "Cloudflare Workers, Fastly Compute, Deno, Bun, Vercel, Netlify, AWS Lambda, Lambda@Edge, and Node.js." "Hono has zero dependencies and uses only the Web Standards." — `https://hono.dev/docs/`
- Cloudflare: `export default app`; "Pass `Env` to the `Hono` as generics, and access the bindings in `c.env`." — `https://hono.dev/docs/getting-started/cloudflare-workers`
- Vercel: "Hono can be deployed to Vercel with zero-configuration." and "Export the Hono app as the default export." It runs "on Node.js by default". — `https://hono.dev/docs/getting-started/vercel`, `https://vercel.com/docs/frameworks/backend/hono`
- Netlify: Hono documents Netlify Edge Functions (Deno) only, with `import { handle } from 'jsr:@hono/netlify'` and `export default handle(app)`. — `https://hono.dev/docs/getting-started/netlify`
- Node: `@hono/node-server` with `serve(app)`. — `https://hono.dev/docs/getting-started/nodejs`
- So the route handlers are shared, and the entry file differs per host. **(inference from the four entries above)**
- What stays Cloudflare-specific:
  - `c.env` bindings: "In Cloudflare Workers Environment variables, secrets, KV namespaces, D1 database, R2 bucket etc." — `https://hono.dev/docs/api/context`
  - `c.executionCtx.waitUntil(...)`: "You can access Cloudflare Workers' specific ExecutionContext." — same page
  - The Wrangler or `cloudflare.config.ts` file, `_headers`, `run_worker_first`, Hyperdrive and D1 themselves (sections 1 and 4).
- Plain environment variables can be read portably: "The `env()` function facilitates retrieving environment variables across different runtimes". — `https://hono.dev/docs/helpers/adapter`
- Vercel Hobby and commercial use: "You shall only use the Services under a Hobby plan for your personal or non-commercial use." — `https://vercel.com/legal/terms`
- Netlify: "Netlify’s Free plan has no restriction on commercial use, so you can launch a product and charge for it within the plan’s credit limit." — `https://www.netlify.com/solutions/web-applications/`
- Other routers Cloudflare's docs mention: itty-router, in one tutorial. — `https://developers.cloudflare.com/workers/tutorials/connect-to-turso-using-workers/`

## 7. The credit card clause

Source: Cloudflare Self-Serve Subscription Agreement, `https://www.cloudflare.com/terms/`. **[checked raw]** — the text below was copied from the page's HTML, not through a summarising tool.

### Exact text in force today

Section 2.2.1 "Restrictions" opens:

> Unless otherwise expressly permitted in writing by Cloudflare, you will not and you have no right to:

Item (h) reads:

> (h) process or collect personal or business credit card information on any web property that is receiving Free Services (as defined below);

"Free Services" is defined in section 2.6:

> We may offer free or trial versions of the Services (“Free Services”) from time to time.

"Paid Services" is defined in section 4.1 as "those Services for which we require a fee".

### A new version takes effect on 2027-01-15

The page carries this notice: "An updated version of this agreement goes into effect January 15, 2027. View the updated terms here." The link goes to `https://www.cloudflare.com/terms-update/`. **[checked raw]**

In the updated version the clause is still 2.2.1(h) and reads:

> (h) process or collect personal or business credit card information on any Internet Property (as defined below) that is receiving Free Services (as defined below);

"Internet Property" is defined in its section 2.5.3 as "your website, including any subdomain thereof, network, or any Internet-connected application". The opening sentence about written permission is unchanged. The updated list gains an item "(k) use the Services in violation of Section 2.7."

### Does a redirect to a hosted checkout fall under it

- The agreement does not define "process or collect" and does not mention hosted checkouts, redirects or payment providers. **[checked raw]**
- The Developer Platform section of the Service-Specific Terms ("Last updated: December 14, 2026") contains no sentence about credit cards on Free Services; its only payment-card sentence concerns a third-party database service. **[checked raw]** — `https://www.cloudflare.com/service-specific-terms-developer-platform/`
- The plans FAQ contains no statement about credit cards, checkout or e-commerce on the Free plan. **[checked raw]** — `https://www.cloudflare.com/plans/faq/`
- No statement by Cloudflare on this point was found; see "Not verified".

### Does Workers Paid lift it

- Section 2.6 goes on to say when a Free Service ends:

  > With respect to each such Free Service, we will make each such Free Service available to you free of charge until the earlier of (a) the end of the free trial period (if applicable) for which you registered to use the Free Service; (b) the start date of your Subscription Term for the Paid Services version of such Free Service; or (c) termination of the Free Service by Cloudflare in our sole discretion.

  **[checked raw]**
- The clause turns on whether the web property "is receiving Free Services". The agreement does not say how a property that uses both a paid service (Workers Paid, billed per account) and a free one (for example a zone on the Free plan) is treated. **[checked raw]**
- No statement by Cloudflare on this point was found; see "Not verified".

## 8. Previews, domains, placement, local development

### Preview deploys

- "Running `npx wrangler preview` creates or updates a Preview for your current branch under the same Worker." It "requires `Wrangler 4.135.0` or later". — `https://developers.cloudflare.com/workers/previews/`
- URL format on workers.dev: "`<preview-name>-<worker-name>.<subdomain>.workers.dev`"; on a custom domain: "`<preview-name>.app.example.com`". — same page
- "Previews do not inherit production settings. Define them in the `previews` block of your Wrangler configuration file." — same page
- "Preview URLs are public by default. Use [Cloudflare Access] to require sign-in." — same page
- Limits: 100 Previews per Worker on Free, 500 on Paid. **(table)** — same page
- Workers Builds (Git integration, GitHub or GitLab): "When enabled, every push to a branch that is not your production branch triggers a preview build." — `https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/`
- Workers Builds limits (Free | Paid): "3,000 per month" | "6,000 per month (then, +$0.005 per minute)" build minutes; 1 | 6 concurrent builds; 20 minutes timeout. **(table)** — `https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/`
- Default build commands are `npx wrangler deploy` and `npx wrangler preview`; for the `cf` tool the listed preview command is `npx cf previews deploy`. — `https://developers.cloudflare.com/workers/ci-cd/builds/configuration/`

### Custom domains

- "To add a Custom Domain, you must have: 1. An [active Cloudflare zone]." — `https://developers.cloudflare.com/workers/configuration/routing/custom-domains/`
- "Unlike Pages, Workers does not support any domain whose nameservers are not managed by Cloudflare." — `https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/`
- Without a domain, a Worker is reachable at `<YOUR_WORKER_NAME>.<YOUR_SUBDOMAIN>.workers.dev`; "It's recommended to run production Workers on a [Workers route or custom domain], rather than on your `workers.dev` subdomain." — `https://developers.cloudflare.com/workers/configuration/routing/workers-dev/`

### Regions and placement

- "By default, [Workers] and [Pages Functions] run in a data center closest to where the request was received." — `https://developers.cloudflare.com/workers/configuration/placement/`
- "Smart Placement is available on all Workers plans." Config: `"placement": { "mode": "smart" }`. A `placement.region` hint takes cloud region names such as `aws:eu-central-1`. — same page
- "[Static assets] are always served from the location nearest to the incoming request." — same page
- With `run_worker_first`, "placement decisions are not optimized correctly as, currently, the entire Worker script is placed as a single unit." — `https://developers.cloudflare.com/workers/static-assets/routing/worker-script/`
- Restricting where code runs: "Regional Services is an Enterprise add-on." "Workers code and secrets are deployed globally to all Cloudflare data centers." — `https://developers.cloudflare.com/data-localization/regional-services/`, `https://developers.cloudflare.com/data-localization/how-to/workers/`
- Storage can be pinned per product: D1 and R2 jurisdictions (section 4; `https://developers.cloudflare.com/r2/reference/data-location/`).

### Local development alongside `vite dev`

- With the Cloudflare Vite plugin, "Your Worker code runs inside a local [`workerd`] process, which closely matches the runtime APIs and behavior of deployed Workers." The scripts stay `vite dev` and `vite build && vite preview`. — `https://developers.cloudflare.com/workers/vite-plugin/`
- `vite preview` "will run your build output locally in the Workers runtime, closely matching its behavior in production." — `https://developers.cloudflare.com/workers/vite-plugin/tutorial/`
- "By default, bindings connect to **local resource simulations** where supported." D1, KV, R2 and Hyperdrive each support local and remote. — `https://developers.cloudflare.com/workers/local-development/`, `https://developers.cloudflare.com/workers/local-development/bindings-per-env/`
- "With remote bindings, your Worker still **runs locally**. For a binding that supports remote connections, `remote: true` routes calls such as `env.MY_KV.put()` to the deployed resource." — `https://developers.cloudflare.com/workers/local-development/`
- Secrets: "Put secrets for use in local development in either a `.dev.vars` file or a `.env` file, in the same directory as the Wrangler configuration file." "Choose to use either `.dev.vars` or `.env` but not both." — `https://developers.cloudflare.com/workers/configuration/secrets/`
- Version 1 keeps local state in `.wrangler/state`. — `https://developers.cloudflare.com/workers/vite-plugin/reference/api/`

## Not verified

**Terms**

- Whether redirecting to a hosted checkout (Stripe Checkout, Paddle, Polar) counts as "process or collect … credit card information" under §2.2.1(h). No Cloudflare-authored statement was found in the agreement, the Service-Specific Terms, the plans FAQ, the developer docs or search results.
- Whether a Workers Paid subscription takes a web property out of "receiving Free Services" when other services on it (the zone plan, R2 or D1 within free allowances) are free. No Cloudflare statement found.
- A Cloudflare community thread asking this exact question exists (`https://community.cloudflare.com/t/pages-workers-free-plan-three-questions-before-i-move-a-small-paid-app/979970`). It returned HTTP 403 to automated fetches, so whether it has a staff answer is unknown.
- The date the current agreement was last updated: the page shows none, only the notice about 2027-01-15.

**Deployment and PWA**

- Nothing here was built or deployed. Whether `vite-plugin-pwa` writes `sw.js` and the precache manifest into the Cloudflare plugin's client output (`dist/client`, or under `.cloudflare/output` for v2) without setting its `outDir` is neither documented nor tested.
- Whether the PWA plugin generates the service worker once or twice in a Cloudflare multi-environment build (issue #940 concerns a different setup).
- How `html_handling`'s redirect of `/index.html` interacts with Workbox precaching `index.html` on Workers; the docs table has no row for the root file.
- The `Content-Type` Workers sends for `.webmanifest`.
- Whether `_headers` in `public/` behaves identically under plugin v2 and `cf deploy`; the page stating it is not version-tagged.
- Whether Workers Builds can deploy a plugin-v2 project; the docs say Wrangler cannot, and no Builds statement covers `cf deploy`.
- Whether plugin v2 is still considered beta: the docs URL says `v2-beta`, npm tags it `latest`.
- Any formal deprecation or end date for Pages; only "Pages continues to work" was found.

**Runtime and auth**

- Whether Better Auth's default scrypt (N=16384, r=16) completes within the 10 ms Free CPU limit, and whether native `node:crypto` scrypt in the Workers runtime counts against request CPU time. No Cloudflare or Better Auth statement or measurement was found. Issue #8860 does not state the plan.
- That Better Auth resolves to native `node:crypto` scrypt on Workers is read from package export maps, not stated in its docs.
- The numeric PBKDF2 iteration cap and scrypt cost cap in the Workers runtime.
- Whether native Node addons are excluded: no explicit sentence found on the compatibility page.
- Better Auth with the Drizzle adapter on D1 is not explicitly documented.
- Clerk: no docs page names Cloudflare Workers; only the README's "any V8 isolates runtime".
- Supabase: no statement about `@supabase/ssr` on Workers specifically.

**Databases**

- Whether Hyperdrive can reach Supabase's direct connection on the Supabase Free plan, where it is IPv6-only without the paid IPv4 add-on, or whether Supabase's pooler is a supported Hyperdrive origin. Neither vendor's docs say.
- Any documented path for moving from D1 (SQLite) to Postgres later; only SQL export is documented.
- Rate limits of the D1 REST API and whether it is meant for production queries.
- Whether D1 read replication has left public beta.
- Whether Supabase keeps any internal backups for Free projects.
- Whether all Neon regions are open to the Free plan.

**Webhooks, R2, portability**

- A Stripe-authored statement that stripe-node supports Cloudflare Workers; the README names Node and Deno only. Whether `createSubtleCryptoProvider()` and `createFetchHttpClient()` still need to be passed explicitly.
- Polar: documented Workers support (its runtime list names browsers, Node, Bun, Deno); whether its `validateEvent` runs without Node's `Buffer`.
- Paddle: Workers support is stated only in the SDK changelog and export map.
- Any way to cap the size of a presigned R2 upload.
- Whether the R2 "checkout flow" requires a payment method on file; the docs say only "subscription" and "checkout flow".
- An explicit statement that streaming an R2 object body through a Worker does not count as CPU time; only the general sentence about waiting on I/O was found.
- Hono on Netlify's Node-based Functions (as opposed to Edge Functions) is not documented by either side.
- Vercel's definition of "commercial" use was not found on its current fair-use pages.

**Method**

- Claims not marked **[checked raw]** came through a fetch tool that summarises pages. Quotes were returned as verbatim but may be shortened, and tables were rebuilt by the tool. The numbers a decision is most likely to turn on (Workers, D1, R2, Hyperdrive, Neon and Supabase limits and prices, the terms clause, the Vite plugin versions) were re-read from raw page text.
- Release pages for Better Auth show day and month without a year; 2026 is taken from surrounding issue dates.
