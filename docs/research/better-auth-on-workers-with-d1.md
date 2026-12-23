# Better Auth in a Cloudflare Worker with D1, beside a React single-page app

Research ticket. Facts only, no recommendation. Every source was read on **2026-12-23**; that is the "date checked" for every claim.

Setting: one Worker serves `/api/*` (Hono), everything else is static assets on the same origin. The client is a React single-page app built with Vite and react-router, installed as a PWA with a service worker from `vite-plugin-pwa`. Users live in Cloudflare D1.

Builds on two earlier notes, which are not repeated here: `docs/research/sign-in-services.md` (branch `research/sign-in-services`) and `docs/research/server-functions-on-cloudflare.md` (branch `research/server-functions-on-cloudflare`). Facts reused from them were re-checked where they could have changed. One did change: the Workers test package was renamed (section 9).

## How to read this

- Text in "quotes" is copied from the cited source. A label such as [BA-CF] points to the list of sources at the end.
- Better Auth documentation was read as the raw `.mdx` files in the repository at tag `v1.7.31` (commit `4428f08`), not through a summarising tool. `main` is 30 commits ahead of that tag; eleven docs files differ, and in the files cited here the differences concern changing an email address and one more mail provider in a list, nothing quoted below [BA-CMP].
- **(source)** marks a fact read from Better Auth's source code at tag `v1.7.31`, not from its documentation.
- **(experiment)** marks something run for this note on 2026-12-23 in a throwaway project: `better-auth` 1.7.31, `@better-auth/passkey` 1.7.31, `hono` 5.0.5, `wrangler` 4.177.0 (workerd 2026-12-17), `vitest` 5.1.2, `@cloudflare/vitest-plugin` 1.13.2, Node 24.22.3. The Worker ran in the local Workers runtime with a local D1 database. Nothing was deployed. What was run is described in [The experiment](#the-experiment).
- **(inference)** marks a conclusion drawn from cited facts that no source states outright.
- Section 5 (iPad) rests on WebKit, Apple, W3C and Google pages. Every quote there was checked against the page's raw text.

## 0. Versions on the day

- `better-auth` on npm: `latest` = **1.7.31**, published 2026-12-18; `beta` = 1.8.0-beta.13 (2026-12-07); older lines `release-1.6` = 1.6.35 (2026-11-19) and `release-1.4` = 1.4.22 (2026-03-16). Licence field: MIT [NPM-BA].
- `@better-auth/passkey`: `latest` = 1.7.31 (2026-12-18), depends on `@simplewebauthn/server` ^13.3.2 and `@simplewebauthn/browser` ^13.3.0 [NPM-PK].
- The command-line tool is the npm package `auth` (`npx auth@latest ...`), version 1.7.31, published from `packages/cli` of the same repository [NPM-AUTH] [BA-CLI].
- `better-auth` 1.7.31 depends on, among others, `kysely` `^0.28.17 || ^0.29.0`, `@better-auth/kysely-adapter` 1.7.31, `@better-auth/drizzle-adapter` 1.7.31, `jose`, `nanostores`, `@better-fetch/fetch` 1.3.3, `@noble/hashes`. `react` `^18.0.0 || ^19.0.0` and `vitest` `^2.0.0 || ^3.0.0 || ^4.0.0 || ^5.0.0` are optional peer dependencies [NPM-BA].

## 1. Setup on Workers with D1

### 1.1 Which adapter

- **The D1 binding is passed directly.** The documented example is `betterAuth({ database: env.DB })` [BA-DB]. No Kysely dialect package and no ORM is needed.
- Behind that, Better Auth ships its own D1 dialect for Kysely. A database object that has `batch`, `exec` and `prepare` gets `D1SqliteDialect` and is marked `transaction = false`, with the comment "D1 has no interactive transactions; only its batch() API." **(source)** [SRC-DIALECT] [SRC-D1]
- Drizzle is the other documented route: `drizzleAdapter(db, { provider: "sqlite" })` [BA-DRIZZLE]. For D1 the database page only says "If you're using Cloudflare D1 with Drizzle or Prisma, use `cloudflare:workers` to access `env` and follow the guides below" [BA-DB].
- The two routes create different tables. The built-in route creates camelCase columns with dates declared as `date`; the CLI's Drizzle output uses snake_case columns and `integer(..., { mode: "timestamp_ms" })` dates **(experiment: CLI output of both)**.
- Joins are optional: "The Kysely SQLite dialect supports joins out of the box since version `1.4.0`. To enable this feature, set `advanced.database.joins` to `true`" [BA-SQLITE]. Not tried on D1.

### 1.2 Where the auth instance is created

- **It does not have to be created per request.** Cloudflare exposes bindings at module scope: "Importing `env` from `cloudflare:workers` is useful when you need to access a binding such as secrets or environment variables in top-level global scope." The limit is I/O: "Workers do not allow I/O from outside a request context." [CF-BIND]
- Better Auth's own D1 example creates the instance at module scope:

  ```ts
  import { env } from "cloudflare:workers";
  import { betterAuth } from "better-auth";

  export const auth = betterAuth({
    database: env.DB,
    // ... rest of config
  });
  ```

  [BA-DB]. Its Cloudflare guide uses the same import [BA-CF]. Its own smoke-test fixture for Workers does the same with Hono and a D1 binding `DB` [SRC-E2E].
- This is newer than Hono's example page, which builds the instance per request with Neon and Drizzle. That page was last changed on 2025-09-07 [HONO-EX].
- What must not live at module scope is a client that keeps connections: "Workers don't allow I/O across requests, so an auth instance at module scope cannot hold a client that keeps connections open, such as a `pg` or `mysql2` pool" [BA-CF]. A D1 binding is not such a client **(inference; the D1 driver holds no connection, [SRC-D1])**.
- A module-scope instance at 1.7.31 served many requests in the local Workers runtime **(experiment)**.

### 1.3 Compatibility flags and environment variables

- "Cloudflare Workers enable Node.js compatibility by default from compatibility date `2026-08-04`. For an earlier date, add the `nodejs_compat` flag" [BA-CF]. Cloudflare confirms the date [CF-NODE].
- This repository's `wrangler.jsonc` has `compatibility_date: "2026-12-22"`, so no flag is needed. With that date and no flags the experiment's Worker ran **(experiment)**.
- "Better Auth reads environment variables from `process.env`. With Node.js compatibility, Workers add variables and secrets to `process.env` from compatibility date `2025-04-01`." The secret is set with `npx wrangler secret put BETTER_AUTH_SECRET` [BA-CF]. A Worker variable `BETTER_AUTH_SECRET` was picked up without passing `secret` in the options **(experiment)**.
- Client address: "Requests to a Worker don't carry the client address in `X-Forwarded-For`, which Better Auth reads by default. Without it, rate limiting falls back to one shared bucket per path." The fix is `advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } }` [BA-CF].
- Work after the response (sending mail): pass `waitUntil` from `cloudflare:workers` as `advanced.backgroundTasks.handler` [BA-CF] [BA-OPT]. Not tried.
- Workers KV cannot be the `secondaryStorage`: it "is eventually consistent, cannot expire a key sooner than 60 seconds, and has no atomic operations" [BA-CF].
- Telemetry is "optional, transparent, and disabled by default." [BA-TEL]

### 1.4 "Production mode" is not detected on Workers

This is the finding most likely to surprise at implementation time. No documentation page states it (the docs folder was searched for `NODE_ENV`); it follows from source and a local experiment.

- Better Auth decides "production" from `NODE_ENV`, read at run time through its own wrapper over `globalThis.process.env`: `nodeENV = env.NODE_ENV ?? ""`, and production means `nodeENV === "production"` **(source)** [SRC-ENV].
- Cloudflare: "`process.env.NODE_ENV` is statically replaced at build time and is not a runtime value." [CF-PROC] Wrangler replaces the literal text `process.env.NODE_ENV` with `"production"` for `wrangler deploy` [CF-BUNDLE]. Better Auth's read is not that literal text, so the replacement does not reach it: in the bundle that `wrangler deploy --dry-run` produced, the line was still `nodeENV = env.NODE_ENV ?? ""` **(experiment)**.
- That production bundle, run unchanged in the local Workers runtime, reported `rateLimit.enabled: false` **(experiment)**.
- What hangs on the detection:
  - `rateLimit.enabled` defaults to it **(source)** [SRC-CTX]. So on a Worker **rate limiting is off unless `rateLimit.enabled: true` is set** **(experiment: five code requests from one address all succeeded and the `rateLimit` table stayed empty)**.
  - Cookie `Secure` flag: decided by `advanced.useSecureCookies`, else by whether `baseURL` starts with `https://`, and only then by production mode **(source)** [SRC-COOKIES]. With `baseURL: "https://..."` the cookie was `Secure` with the `__Secure-` prefix **(experiment)**.
  - Secret: "In production, if it's not set, it will throw an error." [BA-OPT] Outside production a built-in default secret is accepted **(source)** [SRC-CTX].
- A Worker variable `NODE_ENV = "production"` switched the detection on in the local runtime **(experiment)**.
- A comment in Better Auth's own tests names the risk for runtimes where the value is missing: development-mode defaults ("default secret acceptance, no rate limiting, non-Secure cookies") "would carry over into production." **(source)** [SRC-ENVTEST]

### 1.5 Generating and migrating the tables

- Core tables: `user`, `session`, `account`, `verification` [BA-DB]; plus `rateLimit` when rate limits are stored in the database [BA-RL]; plus `passkey` for the passkey plugin [BA-PK]. The email-code and magic-link plugins added no table **(experiment: generated SQL)**.
- The CLI cannot reach D1: "Cloudflare D1 can only be queried through a Cloudflare Worker, so the CLI cannot access it directly." [BA-DB] The CLI can load a config that imports `cloudflare:workers`, because it swaps that module for a stand-in **(source)** [SRC-CLISTUB], but with `database: env.DB` behind the stand-in `npx auth@1.7.31 generate` failed with `TypeError: adapter.createSchema(...).then is not a function` **(experiment)**.
- Three ways to get the tables:
  1. **Programmatic, inside the Worker (the documented D1 way).** "In environments where the CLI isn't available (e.g. Cloudflare Workers, serverless functions), you can run migrations programmatically using `getMigrations` from `better-auth/db/migration`." The documented D1 example exposes a `/migrate` route that calls `runMigrations()`, with the warning "Protect or remove this endpoint in production" [BA-DB]. The returned object also has `compileMigrations()`, which returns the SQL as text **(source)** [SRC-MIG]. On a local D1 that already had the tables it returned nothing to do **(experiment)**.
  2. **CLI against an empty local SQLite file, then `wrangler d1 migrations`.** Not documented as a D1 recipe. `npx auth@1.7.31 generate --config <cli-config> --output migrations/0001_auth.sql -y`, with a second config file that passes the same options and `new Database("./empty.sqlite")` from `better-sqlite3`, wrote plain `create table` and `create index` statements. `wrangler d1 migrations apply DB --local` applied that file to a local D1 database, and the test plugin's `applyD1Migrations` (9.2) applied it in the tests, where Better Auth ran on it **(experiment)**.
  3. **Drizzle.** `npx auth@1.7.31 generate --adapter drizzle --dialect sqlite` wrote a Drizzle schema file from the D1 config, with no database needed **(experiment)**. Then `npx drizzle-kit generate` and `npx drizzle-kit migrate` per [BA-DRIZZLE]. Those two steps were not run.
- Cloudflare side: migrations are `.sql` files in a `migrations` folder, applied with `wrangler d1 migrations apply` and recorded in the table `d1_migrations`; `migrations_dir` on the D1 binding changes the folder [CF-D1MIG]. In Wrangler 4.177.0 the command takes the database name or binding and `--local` (the default) or `--remote` **(experiment: the command's help text)**.
- The SQL the CLI wrote, for the options of the experiment (first table in full, the rest listed) **(experiment)**:

  ```sql
  create table "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null);
  -- then "session", "account", "verification", "passkey", "rateLimit";
  -- child tables carry: "userId" text not null references "user" ("id") on delete cascade
  -- indexes: session_userId_idx, account_userId_idx, verification_identifier_idx, passkey_userId_idx, passkey_credentialID_idx
  ```
- Runtime check: "When the auth instance is first used, Better Auth checks that your database has the tables and columns it needs. If they don't match, requests fail with an error that explains how to fix it." It can be turned off with `advanced.database.validateSchema: false` [BA-DB].

### 1.6 What the missing interactive transactions change

- D1: "It rejects SQL transaction control statements such as `BEGIN`, `COMMIT`, `END`, `ROLLBACK`, `SAVEPOINT`"; several statements commit together only through `env.DB.batch([...])` [CF-D1SQL].
- Better Auth's D1 driver throws on a transaction start ("D1 does not support interactive transactions. Use the D1 batch() API instead.") **(source)** [SRC-D1]. With `transaction: false`, "writes are applied as they happen and cannot roll back" **(source comment)** [SRC-TX].
- Documented consequences:
  - Hooks: "If transactions aren't enabled for your database adapter, the hook also runs when a later step of the same request fails, because the database change was already applied." [BA-DB]
  - Sign-up mail: "A request can still fail after the email is sent if the account stays saved, for example on an adapter without transactions" [BA-EMAIL].
  - Password reset: "A standalone MongoDB server and Cloudflare D1 don't support them." "If transactions aren't enabled for your database adapter, the token is spent and sessions are revoked before the password is saved." [BA-EP]
  - The SCIM plugin does not work: "Cloudflare D1 does not support interactive transactions. SCIM cannot provision users or groups on D1." [BA-SCIM] (Not a plugin this app needs.)
- Account deletion removes sessions, accounts and the user inside one `runWithTransaction` call **(source)** [SRC-INTERNAL]; on D1 these run one after another without rollback **(inference from the facts above)**.
- A code-based sign-in is several writes too (consume the code, create the user on first use, create the session). No source lists what a failure between them leaves behind on D1.

### 1.7 Known issues on Workers and D1

All closed. They show where the 1.7 line broke on D1 and when it was fixed.

| Issue | Opened | Closed | What |
|---|---|---|---|
| #10976 | 2026-08-24 | 2026-08-25 | "getMigrations() fails on Cloudflare D1 with SQLITE_AUTH since 1.7" [GH-10976] |
| #11346 | 2026-09-20 | 2026-09-23 | "1.7.3+: runtime schema validation breaks every request on Cloudflare D1" [GH-11346] |
| #11483 | 2026-09-30 | 2026-10-10 | D1 queries were serialised "behind a mutex shared across" requests; fixed by pull request #11490 [GH-11483] |
| #11651 | 2026-10-08 | 2026-11-11 | "Runtime schema check can hang every auth request in a Cloudflare Workers isolate when the first request is cancelled" [GH-11651] |
| #12053 | 2026-10-26 | 2026-12-10 | a query went over D1's limit of 100 bound parameters (organization plugin); related fix #13298 merged 2026-12-11 [GH-12053] |
| #8860 | 2026-03-31 | 2026-04-01 | "email/password sign-up exceeds CPU time limit on Cloudflare Workers" (pure-JS scrypt, version 1.4.18); fixed by #8685, see 4.5 [GH-8860] |

- Two fixes merged on 2026-11-11: "start a module-scope auth instance cleanly on Cloudflare Workers" (#12448) and "keep verification consumes from hanging on Cloudflare Workers" (#12451) [GH-12448] [GH-12451].
- One D1 issue is open: #11207, about the SSO plugin [GH-11207].
- The repository carries a Workers smoke-test fixture (Hono, D1, module-scope instance, started with Wrangler's `createTestHarness`), with test files for the cases above (`d1-concurrency`, `schema-check`, `module-scope`, `cold-start`, `migration`) [SRC-E2E].

### 1.8 The configuration that ran

Every option below is documented (labels on the right). Together they ran in the local Workers runtime on local D1 **(experiment)**. The two files are reduced from the experiment's, where the options sat in a shared function together with the other plugins.

```ts
// src/auth.ts
import { env } from "cloudflare:workers";                     // [CF-BIND] [BA-DB]
import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins";               // [BA-OTP]

export const auth = betterAuth({
  baseURL: "https://app.example.test",                        // [BA-OPT]; or BETTER_AUTH_URL
  database: env.DB,                                           // [BA-DB]
  advanced: {
    ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },    // [BA-CF]
  },
  rateLimit: { enabled: true, storage: "database" },          // [BA-RL]; why `enabled`: 1.4
  plugins: [
    emailOTP({
      async sendVerificationOTP({ email, otp, type }) { /* send mail */ },
    }),
  ],
});
```

```ts
// src/index.ts
import { Hono } from "hono";
import { auth } from "./auth";

const app = new Hono();
app.all("/api/auth/*", (c) => auth.handler(c.req.raw));       // [BA-HONO]
export default app;
```

- `BETTER_AUTH_SECRET` came from a Worker variable.
- Size: the Worker with the email-code, magic-link, passkey and test plugins, Google and Hono was "2639.62 KiB / gzip: 485.09 KiB" in `wrangler deploy --dry-run`. `wrangler check startup` measured 61.4 ms of active start-up time on the local machine **(experiment)**. Cloudflare's limits are 64 MiB and 1 second of start-up [CF-LIMITS].

## 2. Session check on the server

- Plain call: `auth.api.getSession({ headers })` with the request's headers. As Hono middleware, from the documentation [BA-HONO]:

  ```ts
  import { createMiddleware } from "hono/factory";
  import { auth } from "./auth";

  type Env = { Variables: { session: typeof auth.$Infer.Session | null } };

  export const sessionMiddleware = createMiddleware<Env>(async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    c.set("session", session);
    await next();
  });
  ```

  It returned the user for a valid cookie and null without one **(experiment)**.
- "Server-side requests made using `auth.api` aren't affected by rate limiting." [BA-RL]
- **Cookie.** After sign-in the response carried
  `Set-Cookie: __Secure-better-auth.session_token=<token>.<signature>; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=Lax` **(experiment)**. The attributes are the defaults in the code: `sameSite: "lax"`, `path: "/"`, `httpOnly: true`, `maxAge` = the session's lifetime **(source)** [SRC-COOKIES].
- `HttpOnly` means page script cannot read the cookie **(the attribute's definition)**.
- **Database cost of a check.** One read; a write only when the session is due for refresh (section 6) **(source)** [SRC-SESSION]. An optional cookie cache avoids the read for a short time; its price: "revoked sessions may remain active on other devices until the cookie cache expires" [BA-SESS]. Off by default.
- **CSRF and origin checks**, as documented [BA-SEC]:
  - "Each request's `Origin` header is verified to confirm it comes from your application or another explicitly trusted source." The app's base URL is trusted by default.
  - "Session cookies use the `SameSite=Lax` attribute by default".
  - A `POST /api/auth/sign-out` with a foreign `Origin` returned `403 {"message":"Invalid origin","code":"INVALID_ORIGIN"}` **(experiment)**.
- **Our own routes are not covered.** "A direct `auth.api` call skips them, even when you pass the browser's headers." For a route of ours that changes state, the documentation gives this check [BA-SEC]:

  ```ts
  const origin = request.headers.get("origin");
  const context = await auth.$context;
  if (!origin || !context.isTrustedOrigin(origin)) {
    return new Response(null, { status: 403 });
  }
  ```
- **Same-origin setup.**
  - Client: "If the auth server is running on the same domain as your client, you can skip this step" (passing `baseURL`) [BA-CLIENT].
  - Server: `baseURL` or `BETTER_AUTH_URL` must be set; "Relying on request inference is not recommended" [BA-OPT]. With only `baseURL` set, the trusted origins were exactly that one origin **(experiment)**. CORS middleware is for other origins only [BA-HONO].
  - "The resulting Hono route must match your Better Auth `basePath`, which defaults to `/api/auth`." [BA-HONO]
  - Preview deployments have other host names; with one fixed `baseURL` their origin is not trusted **(inference)**. The options page describes a form of `baseURL` with `allowedHosts` for this [BA-OPT]; not tried.
  - Static assets: with a Worker script, `assets.not_found_handling` set and a compatibility date of 2025-04-01 or later, "*navigation requests* will not invoke the Worker script". Cloudflare's own example of a navigation that then gets HTML instead of the Worker is an OAuth callback. `run_worker_first` with route patterns (Cloudflare's example: `["/api/*", "!/api/docs/*"]`) gives "explicit control over which requests should be handled by your Worker script" [CF-SPA]. The magic-link URL and the Google return URL are navigations to `/api/auth/...` (section 4).

## 3. React client without Next.js

### 3.1 Setup

- `import { createAuthClient } from "better-auth/react"`; plugins such as `emailOTPClient()` come from `better-auth/client/plugins`; `passkeyClient()` from `@better-auth/passkey/client` [BA-CLIENT] [BA-OTP] [BA-PK].
- `useSession()` returns `data`, `isPending`, `isRefetching`, `error`, `refetch` [BA-CLIENT] **(source)** [SRC-REACT].
- "The Better Auth client uses `credentials: "include"` by default." [BA-HONO]
- Options under `sessionOptions`: `refetchInterval` (default 0, off), `refetchOnWindowFocus` (default true), `refetchWhenOffline` (default false) [BA-CLIENT].

### 3.2 What the client knows without network

- **Nothing is persisted.** The session store starts in memory as `data: null, error: null, isPending: true` on every page load **(source)** [SRC-ATOM]. The client's only use of `localStorage` is the key `better-auth.message`, a signal between tabs that carries an event name and a time, not the session **(source)** [SRC-BC].
- The session cookie is `HttpOnly` (section 2), so script cannot use it to tell whether someone is signed in **(inference)**.
- **Cold start offline** **(experiment: `better-auth/react` 1.7.31, `fetch` made to reject, `navigator.onLine` false)**:
  - The store still attempts `GET /api/auth/get-session` once. `refetchWhenOffline` only gates later refetches **(source)** [SRC-ATOM] [SRC-REFRESH].
  - After the failed request the state is `data: null, isPending: false, error: TypeError("Failed to fetch")`. The error has no HTTP status.
  - `await authClient.getSession()` rejects with that `TypeError`; it does not return `{ error }`.
  - So "signed out" and "offline" both give `data: null`. They differ in `error`: null when the server answered "no session", set when the request failed.
- **Losing the network after the session was loaded** **(experiment)**: a failed refetch keeps `data` and sets `error`; the same for a 500 answer. In the code, only an error with status 401 clears `data` **(source)** [SRC-ATOM].
- **When the network returns**, the store refetches on the browser's `online` event, and when the page becomes visible again (`visibilitychange`) unless a session request was made in the last 5 seconds **(source)** [SRC-REFRESH].
- **Seeding the store.** `authClient.hydrateSession(session)` exists for server rendering: "Only the first non-null call to `hydrateSession` takes effect." [BA-CLIENT] Called with a session object before the first read while offline, the store showed that data at once and kept it after the failed request, with `error` set **(experiment)**. Feeding it a copy the app saved itself is not a documented use.
- **What the app must keep itself** to start offline while signed in **(inference from the facts above)**: its own stored copy of who is signed in (for example the user from the last successful session answer), and its own rule for telling "offline, still signed in" (request failed, no status) from "signed out" (answer `null`, or status 401).

### 3.3 Service worker and `/api/auth/*`

- Better Auth sends `cache-control: no-store` on `/get-session` **(source)** [SRC-SESSION]; observed **(experiment)**.
- Workbox touches a request only if a route matches: "Without a default handler, unmatched requests will go against the network as if there were no service worker present." "All routes by default are assumed to be for GET requests." [WB-ROUTING] The repository's `vite.config.ts` has precaching and no `runtimeCaching`, so `fetch()` calls to `/api/auth/*` pass through today **(inference)**.
- Navigations are different. From the earlier note: the navigation fallback answers a navigation that is not precached with the cached `index.html`, before the request reaches the network. The installed `vite-plugin-pwa` 2.0.0 still sets `navigateFallback: "index.html"` by default **(read in its built code in `node_modules`)**. Two auth URLs are opened as navigations: `/api/auth/magic-link/verify?...` and `/api/auth/callback/google` (section 4). The repository's `navigateFallbackDenylist` holds only `/^\/cdn-cgi\//` today. An entry for `/api/` in that list is the exclusion the earlier note documents.
- No Better Auth docs page mentions service workers, PWAs or offline use (searched the docs folder) [BA-TREE].

## 4. Sign-in methods and what each needs

All of them need the Worker, D1 and `BETTER_AUTH_SECRET`. "Email is a key part of Better Auth, required for all users regardless of their authentication method." [BA-EMAIL]

| Method | Package | Extra table | Needs outside the Worker | Leaves the page? |
|---|---|---|---|---|
| Email one-time code | `emailOTP` from `better-auth/plugins` | none | a way to send mail | no |
| Magic link | `magicLink` from `better-auth/plugins` | none | a way to send mail | the link is opened from the mail app |
| Passkey | `@better-auth/passkey` | `passkey` | a stable domain (the passkey is bound to it) | no (system dialog) |
| Google | built in (`socialProviders.google`) | none | a Google OAuth client | full-page redirect to Google and back |
| Email and password | built in (`emailAndPassword`) | none | mail only for reset or verification | no |

### 4.1 Email one-time code

- Flow: `authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" })` (`POST /email-otp/send-verification-otp`), then `authClient.signIn.emailOtp({ email, otp })` (`POST /sign-in/email-otp`) [BA-OTP].
- Sending is ours, in `sendVerificationOTP`. "It is recommended to not await the email sending to avoid timing attacks. On serverless platforms, use `waitUntil` or similar to ensure the email is sent." [BA-OTP]
- **Sign-up is implicit.** "If the user is not registered, they'll be automatically registered." "To prevent automatic sign-up, pass `disableSignUp` as `true`" [BA-OTP]. A first sign-in created a `user` row with `emailVerified: true` and an empty `name`, and no `account` row **(experiment)**.
- Defaults [BA-OTP]:

  | Option | Default |
  |---|---|
  | `otpLength` | 6 digits |
  | `expiresIn` | 300 seconds |
  | `allowedAttempts` | 3, then the error code `TOO_MANY_ATTEMPTS` |
  | `resendStrategy` | `"rotate"` (a new code on each request) |
  | `storeOTP` | `"plain"`; `"hashed"` and `"encrypted"` exist |
  | `disableSignUp` | `false` |

- Observed **(experiment)**: three wrong codes each gave `400 INVALID_OTP`; the fourth attempt gave `403 TOO_MANY_ATTEMPTS`; the correct code was then refused.
- The plugin's own rate limit: 3 requests per 60 seconds per client address on each of its paths, among them `/email-otp/send-verification-otp` and `/sign-in/email-otp` **(source)** [SRC-OTP]. With rate limiting enabled, the fourth request for a code within the window got `429` with `X-Retry-After: 60` **(experiment)**.
- The request for a code answered `{"success":true}` for a new address and for an existing user's address alike **(experiment)**.
- Advisory of 2026-11-03, "Email OTP attempt limit can be raced and codes are loosely bound to addresses" (medium): fixed from 1.7.16 [GH-ADV].

### 4.2 Magic link

- `authClient.signIn.magicLink({ email, callbackURL })`; the server calls our `sendMagicLink({ email, token, url })` [BA-ML].
- The link is a GET to the server: `https://<origin>/api/auth/magic-link/verify?token=<token>&callbackURL=%2Fwelcome`. It answered `302` to the callback URL with the session cookie set. A second use answered `302` to `...?error=INVALID_TOKEN` **(experiment)**.
- The cookie is therefore set in whichever browser opens the link **(inference)**. Section 5 says what that means on an iPad.
- Defaults: `expiresIn` 300 seconds; single use; rate limit `{ window: 60, max: 5 }`; sign-up automatic unless `disableSignUp` is `true` [BA-ML].

### 4.3 Passkey

- "The passkey plugin implementation is powered by SimpleWebAuthn behind the scenes." It adds the table `passkey` [BA-PK].
- **A passkey is added by a user who is already signed in**: "To add or register a passkey make sure a user is authenticated and then call the `passkey.addPasskey` function". Passkey-first sign-up needs `registration.requireSession: false` and a `resolveUser` function of our own [BA-PK]. Without a session the registration endpoint answered `401` **(experiment)**. So a passkey is a second method beside another one, unless that extra code is written **(inference)**.
- Sign-in: `authClient.signIn.passkey()`; `autoFill: true` uses the browser's passkey autofill [BA-PK].
- `rpID` and `origin` default from `baseURL` [BA-PK]. With `baseURL` set, the options carried `rpId` = the host name, algorithms `-8, -7, -257`, `residentKey: "preferred"`, `userVerification: "preferred"` **(experiment)**.
- Both options endpoints answered in the local Workers runtime **(experiment)**. Checking a real passkey response in a Worker was not exercised.

### 4.4 Google

- Needs a Google Cloud OAuth client of type "Web application" with the redirect URI `https://<domain>/api/auth/callback/google`, and `clientId` and `clientSecret` under `socialProviders.google` [BA-GOOGLE].
- `authClient.signIn.social({ provider: "google" })` asks the server for a URL and then sets `window.location.href` to it, a full-page navigation **(source)** [SRC-REDIRECT]. The server answered `{ redirect: true, url: "https://accounts.google.com/o/oauth2/v2/auth?..." }` with `redirect_uri=https://<origin>/api/auth/callback/google`, PKCE parameters, and a cookie `__Secure-better-auth.state` (`Max-Age=300`, `SameSite=Lax`) **(experiment)**.
- That state cookie must come back on the return navigation, so start and return have to happen in the same browser storage **(inference from the cookie)**.
- Without redirect: "If ID token is provided no redirection will happen, and the user will be signed in directly." A One Tap plugin exists [BA-GOOGLE]. Neither was looked at further.

### 4.5 Email and password

- `emailAndPassword: { enabled: true }` [BA-EP]. Password length 8 to 128 by default **(source)** [SRC-CTX].
- Hashing is scrypt [BA-EP]. **Changed since the earlier note:** the pure-JavaScript scrypt behind issue #8860 is no longer what a Worker gets. The fix (#8685) was merged on 2026-04-01 [GH-8860]. `@better-auth/utils` 0.5.3 has a `workerd` export condition that selects its `node:crypto` implementation of the password module, with the same parameters (N 16384, r 16, p 1) [NPM-UTILS] [SRC-PW]; the experiment's Worker bundle contained that file and not the pure-JavaScript one **(experiment)**. The CPU time it takes on Cloudflare was not measured.
- Without mail there is no password reset: "To allow users to reset a password first you need to provide `sendResetPassword` function" [BA-EP].
- Sign-up reveals registered addresses by default: "With the default configuration, the endpoint still returns a `422` error for existing emails." [BA-EP]

### 4.6 Sending mail

- "Better Auth works with any transactional email provider" [BA-EMAIL].
- Cloudflare has its own, called from a Worker through a `send_email` binding [CF-EMAILSEND]: "**Email Sending** Beta sends outbound transactional emails." "On the Workers Free plan, Email Sending sends only to verified destination addresses in your account. Sending to any other recipient requires the Workers Paid plan." Workers Paid: "3,000 included per month, then $0.35 per 1,000 emails" [CF-EMAIL] [CF-EMAILPRICE].

## 5. Installed web app on iPad

**No primary source says, for iPadOS 26 or 27, where a link tapped in Mail opens, whether a Google redirect completes inside a Home Screen web app, or that passkeys work there.** Every positive Apple or WebKit statement found dates from 2019 to 2023. Safari release notes and WebKit posts from 18.0 to 27.3 were searched and add nothing on these points.

### 5.1 Storage is separate from Safari

- Apple, WWDC 2023, naming iOS: "Home Screen web apps have a standalone, app-like experience on iOS, with separate cookies and storage from the browser." [AP-WWDC23]
- An Apple engineer on WebKit bug 181849 (2022-02-01): "The current behavior (on Apple platforms) is by design. Home Screen apps are created as isolated entities without shared state with the browser." [WK-181849]
- Since 17.2, cookies are copied once, at install: "Added support for copying cookies when saving a website to the Home Screen on iOS and iPadOS." [AP-SAF172] WebKit: "when they tap “Add to Home Screen” and create a web app, the cookies are copied over, including the information about login state. This will only work if the authentication state is stored within cookies. No other kind of local storage is copied over. After a user adds a web app to the Home Screen or Dock, no other website data is shared" [WK-172].
- Better Auth keeps the sign-in state in a cookie (section 2), so a user who is signed in in Safari when installing starts signed in **(inference from the two facts)**. A bug report of 2026-09-27 describes this copy as still happening; it is a reporter's account, Apple's reply is a tracking number [WK-325412].

### 5.2 A link tapped in Mail

- **iPadOS: not verified.** No Apple or WebKit statement names iOS or iPadOS.
- Apple, WWDC 2023, in the part about web apps on Mac: "Some websites use email links to automatically sign in users by opening the link. Since links from email will open in the default browser, this will not automatically sign users in to the web app that they already have. You may want to provide an alternative one-time code in the email that your user can easily enter into the sign-in flow on your site." [AP-WWDC23]
- Opening links in a web app was added for macOS only: "Added support for opening links directly in web apps on macOS." (Safari 18.0, 2024-09-16) [AP-SAF18]
- WebKit bug 318623 (opened 2026-07-05, status New) asks for exactly this on Home Screen web apps. Its reporter writes "Such links always open in Safari"; Apple's only reply is a tracking number [WK-318623]. WebKit's standards-positions request for the manifest member `handle_links` was closed on 2026-07-13 as "proposal withdrawn" [WK-SP693].
- If the link opens in Safari, the magic-link cookie (4.2) lands in Safari's storage and the installed app stays signed out **(inference from 5.1)**.

### 5.3 OAuth redirect

- WebKit on iOS and iPadOS 13 (2019-12-20): Home Screen web apps got an "improved login flow to work in-line without switching to Safari" [WK-13].
- Apple, WWDC 2023, naming iOS: "In Home Screen web apps on iOS, links outside the scope will open in Safari View Controller." [AP-WWDC23]
- Apple, same session, in the part about Mac: "Authentication through OAuth on a third-party domain will still open in your web app. This is done through heuristics." [AP-WWDC23]
- Safari 17.2 release notes, platform not stated: "Fixed an issue where some login pages unexpectedly open in Safari." [AP-SAF172]
- Google: "A developer must not direct a Google OAuth 2.0 authorization request to an embedded user-agent under the developer's control." [G-POLICY] Google's pages name `WKWebView` as blocked and `SFSafariViewController` as "also a supported option" for native apps [G-WEBSERVER]; none of the pages read mentions Home Screen web apps.
- Not stated anywhere: whether a full-page redirect (4.4), as opposed to a tapped link, stays in the web app on iPadOS, and whether cookies set in a Safari View Controller sheet reach the web app's storage.

### 5.4 Passkeys and one-time codes

- Passkeys in Safari: "Added support for passkeys on iOS 16." (Safari 16) and "Added support for passkeys on macOS Big Sur, macOS Monterey, macOS Ventura, and iPadOS 16." (Safari 16.1) [AP-SAF16]. Neither names Home Screen web apps.
- Apple recommends passkeys in the web-app sign-in passage of WWDC 2023 ("consider adopting passkeys for authentication on your site") without saying they work inside a Home Screen web app [AP-WWDC23].
- Codes from Mail: iPadOS 17 added "One-time verification code AutoFill from Mail autofill in Safari so you can log in without leaving the browser" [AP-IPADOS17]. It names Safari only.

### 5.5 Which methods stay inside the installed app

| Method | Inside the installed app? | Basis |
|---|---|---|
| Email code, typed in | Yes: every request goes to the app's own origin, nothing navigates away | **(inference)**; it is also what Apple suggests in place of email links [AP-WWDC23] |
| Email and password | Yes, same reason | **(inference)** |
| Passkey | Not verified | no statement for Home Screen web apps (5.4) |
| Magic link | Not verified for iPadOS; Apple's 2023 statement says email links open in the default browser | 5.2 |
| Google redirect | Not verified | 5.3 |

The user does leave the app to read the code in Mail; whether the keyboard offers the code inside a Home Screen web app is not verified.

## 6. Session lifetime, sign-out, devices, account deletion

### 6.1 Lifetime and refresh

- "The session expires after 7 days by default. But whenever the session is used and the `updateAge` is reached, the session expiration is updated to the current time plus the `expiresIn` value." Defaults: `expiresIn` 7 days, `updateAge` 1 day [BA-SESS]. Both can be changed.
- Observed **(experiment)**: a session whose expiry was set to five days ahead came back from `GET /get-session` with its expiry seven days ahead and a new `Set-Cookie` with `Max-Age=604800`.
- So a device that reaches the server at least once in 7 days stays signed in; one that is away for longer is signed out at the next contact **(inference from the rule)**.
- "A session is considered fresh if its `createdAt` is within the `freshAge` limit. By default, the `freshAge` is set to **1 day**" [BA-SESS]. Some endpoints need a fresh session.

### 6.2 What the client sees when the session has expired

**(experiment; the code is in [SRC-SESSION])**

| Call | Answer |
|---|---|
| `GET /api/auth/get-session`, session expired or revoked | `200`, body `null`, and `Set-Cookie` headers that clear the cookies; the expired row is deleted |
| `GET /api/auth/get-session`, no cookie | `200`, body `null` |
| A Better Auth endpoint that needs a session (`/list-sessions`) | `401 {"message":"Unauthorized","code":"UNAUTHORIZED"}` |
| A route of ours using the middleware of section 2 | whatever it returns for a null session |

In the client store, `200 null` gives `data: null, error: null`; a 401 gives `data: null` **(experiment)**.

### 6.3 Sign-out

- `await authClient.signOut()` [BA-BASIC]. It is `POST /sign-out`; the answer was `{"success":true}` with the cookies cleared **(experiment)**; the server deletes the session row **(source)** [SRC-SIGNOUT].
- It needs the network. The cookie is `HttpOnly`, so page script cannot remove it while offline **(inference)**.

### 6.4 Several devices

- Each sign-in creates its own session row; two sign-ins for one user gave two rows **(experiment)**.
- `authClient.listSessions()`, `revokeSession({ token })`, `revokeOtherSessions()`, `revokeSessions()` [BA-SESS]. After `revokeOtherSessions` on one device, the other device's next `get-session` returned `200 null` **(experiment)**.
- The multi-session plugin is something else: "multiple active sessions across different accounts in the same browser" [BA-MULTI].

### 6.5 Account deletion

- Built in, off by default: "Better Auth provides a utility to hard delete a user from your database. It's disabled by default", enabled with `user: { deleteUser: { enabled: true } }`, called with `authClient.deleteUser()` [BA-USERS].
- Who may delete: the user's password, or a fresh session (signed in within `freshAge`), or a confirmation link sent through `sendDeleteAccountVerification` [BA-USERS]. For a user without a password: within a day of signing in, or by mail link **(inference)**.
- Hooks for the user's other rows: `user.deleteUser.beforeDelete` and `afterDelete` [BA-USERS]; also `databaseHooks.user.delete.before` and `.after` [BA-DB]. `beforeDelete` and `afterDelete` both ran **(experiment)**.
- Foreign keys do the same job without a hook: "By default, D1 enforces that foreign key constraints are valid within all queries and migrations." [CF-D1FK] A row in an app table declared with `references "user" ("id") on delete cascade` was gone after `POST /delete-user` on local D1 **(experiment)**.
- Deletion is not atomic on D1 (1.6).

## 7. Rate limiting on Workers

- Built in. "Rate limiting is disabled in development mode by default." [BA-RL] On a Worker it has to be enabled explicitly (1.4).
- General rule when enabled: 100 requests per 10 seconds [BA-RL]. Stricter built-in rules per client address **(source)** [SRC-RL] [SRC-OTP] [SRC-ML]:

  | Paths | Limit |
  |---|---|
  | `/sign-in*`, `/sign-up*`, `/change-password*`, `/change-email*` | 3 per 10 s |
  | `/request-password-reset`, `/send-verification-email`, `/forget-password*` | 3 per 60 s |
  | each email-code path, such as `/email-otp/send-verification-otp` and `/sign-in/email-otp` | 3 per 60 s |
  | `/sign-in/magic-link`, `/magic-link/verify` | 5 per 60 s |

- Where a core rule and a plugin's rule both match a path, as for `/sign-in/email-otp`, the plugin's rule is used; an entry in `rateLimit.customRules` overrides both **(source)** [SRC-RL].
- Storage: "By default, rate limit data is stored in memory, which may not be suitable for many use cases, particularly in serverless environments." Alternatives: `storage: "database"` (table `rateLimit`), `"secondary-storage"`, or `customStorage` with a `consume` function of our own [BA-RL].
- With `storage: "database"` on local D1 **(experiment)**: rows had keys of the form `<address>|<path>`; the fourth request for a code in 60 seconds from one address got `429` with `X-Retry-After: 60`; requests without `cf-connecting-ip` shared the key `no-trusted-ip|<path>`.
- Each limited request then costs D1 reads and writes **(inference)**.
- Cloudflare's rate limiting binding is an alternative that needs no database: a `ratelimits` entry with `simple: { limit, period }` in the Wrangler file, then `const { success } = await env.MY_RATE_LIMITER.limit({ key })`. Its limits: `period` "Must be either `10` or `60`"; "Rate limits are approximate and apply separately in each Cloudflare location."; Cloudflare advises against IP addresses as keys [CF-RL]. No source shows it wired into Better Auth.
- Independent of the address, each code allows three attempts (4.1).

## 8. CPU cost of a code-based sign-in

- **No published measurement was found** for Better Auth's email-code or magic-link sign-in on Workers: not in its documentation, not in its issue tracker (issue titles searched for "CPU", "workers", "workerd"). The one CPU report is about password hashing with the old pure-JavaScript scrypt [GH-8860].
- Cloudflare's general figures: "The average Worker uses approximately 2.2 ms per request. Heavier workloads that handle authentication, server-side rendering, or parse large payloads typically use 10-20 ms." The limit per request is 10 ms on Workers Free and 30 seconds by default on Workers Paid; waiting for the database does not count [CF-LIMITS].
- A code-based sign-in hashes no password; the cookie is signed with an HMAC **(source)** [SRC-COOKIES].
- Local elapsed time, warm, 30 rounds, including the local D1 queries **(experiment)**: request a code, median 2 ms (max 8); sign in with the code, median 3 ms (max 6); `get-session`, median 1 ms (max 7). This is elapsed time on a development machine, not CPU time on Cloudflare.
- Start-up runs once per isolate and has its own limit of 1 second [CF-LIMITS]; locally it took 61.4 ms of active time **(experiment)**. Wrangler reports the real value at deploy as `startup_time_ms` [CF-LIMITS].

## 9. Testing

### 9.1 The Workers test package was renamed

- `@cloudflare/vitest-pool-workers` (0.23.0, 2026-10-07) is deprecated on npm: "@cloudflare/vitest-pool-workers has been renamed to @cloudflare/vitest-plugin. This package will not receive future updates." Its peer range is `vitest ^4.1.0` only [NPM-POOL].
- `@cloudflare/vitest-plugin`: `latest` = 1.13.2 (2026-12-21), peer `vitest ^4.1.0 || ^5.0.0` [NPM-VP]. "Vitest 5 requires `@cloudflare/vitest-plugin` `1.4.0` or later." [CF-VFIRST] This repository uses `vitest ^5.1.2`.

### 9.2 Tests inside the Workers runtime with local D1

- Tests run in the Workers runtime; D1 is "Simulated locally" [CF-VITEST].
- Configuration as run, minus type casts and one line that passed extra test variables **(experiment)**, built from the documented pieces `cloudflareTest()`, `readD1Migrations()` and `applyD1Migrations()` [CF-VITEST] [CF-VCONF] [CF-VAPI]:

  ```ts
  // vitest.config.ts
  import path from "node:path";
  import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
  import { defineConfig } from "vitest/config";

  export default defineConfig(async () => {
    const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
    return {
      plugins: [
        cloudflareTest({
          wrangler: { configPath: "./wrangler.jsonc" },
          miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
        }),
      ],
      test: { setupFiles: ["./test/apply-migrations.ts"] },
    };
  });
  ```

  ```ts
  // test/apply-migrations.ts
  import { applyD1Migrations } from "cloudflare:test";
  import { env } from "cloudflare:workers";
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  ```
- A test calls the Worker with `exports.default.fetch(new Request(...))`, `exports` imported from `cloudflare:workers`. Ten tests against the Better Auth routes passed this way **(experiment)**.
- This repository's `vite.config.ts` sets `test.environment: 'jsdom'` for the React tests. The Workers tests need their own Vitest project or config file **(inference; they run in a different runtime)**.
- Better Auth's `vitest` peer range once clashed with Cloudflare's test package (#6759, closed 2025-12-15) [GH-6759]; the current range includes Vitest 5 [NPM-BA].

### 9.3 A signed-in test user without sending mail

1. **Our own send function.** `sendVerificationOTP` is ours [BA-OTP]; in a test it can hand the code to the test instead of sending mail. Not run.
2. **Ask the server for a code.** `auth.api.createVerificationOTP({ body: { email, type: "sign-in" } })` is a server-only endpoint that returns the code **(source)** [SRC-OTPROUTES]. It returned a six-digit code that signed in **(experiment)**.
3. **The test plugin.** `testUtils()` from `better-auth/plugins` [BA-TEST]:

   ```ts
   const ctx = await auth.$context;
   const test = ctx.test;
   const user = await test.saveUser(test.createUser({ email: "test@example.com" }));
   const { headers, cookies } = await test.login({ userId: user.id });
   ```

   `saveUser` and `login` gave a cookie that our session route accepted, with no code and no mail **(experiment)**. With `testUtils({ captureOTP: true })`, `test.getOTP(email)` returned the last code **(experiment)**.
   - "This plugin is designed for test environments only. It does not add public routes, but it does expose privileged helpers on `ctx.test`." [BA-TEST] So it belongs in a test-only auth configuration.

### 9.4 Other ways

- **Wrangler's test harness** runs the built Worker from a Node test: `import { createTestHarness } from "wrangler"` [CF-TSERVER]. Better Auth's own Workers tests use it [SRC-E2E]. It started the experiment's Worker **(experiment)**.
- **In Node, without the Workers runtime**: `better-sqlite3` as `database` [BA-SQLITE]. That is the plain SQLite dialect, not the D1 one, so D1's restrictions (no transactions, 100 bound parameters, the cases of 1.7) are not exercised **(inference)**.
- `getTestInstance` from `better-auth/test` appears only in the contributing guide, for tests of Better Auth itself [BA-CONTRIB].
- For the React side, the client's `fetch` can be replaced; the offline results of 3.2 were produced that way **(experiment)**.

## 10. Licence and maintenance

- Licence: "The MIT License (MIT)", "Copyright (c) 2024 - present, Bereket Engida" [SRC-LICENSE].
- Repository on the day: 31,187 stars, 1,046 open issues and pull requests, last push 2026-12-23, not archived [GH-REPO].
- Releases: 32 stable 1.7.x releases from 1.7.0 (2026-08-18) to 1.7.31 (2026-12-18), five of them since 2026-11-20; 1.8.0 in beta since 2026-10-15 [NPM-BA].
- 303 commits on the default branch between 2026-11-23 and 2026-12-23 [GH-REPO].
- "We only support the latest version of Better Auth. Older versions are not supported." Reports are answered "within 72 hours" [SRC-SECURITY]. The 1.6 line nevertheless got a release on 2026-11-19 [NPM-BA].
- Published security advisories: 49 in total, 39 of them in 2026 (4 critical, 19 high, 13 medium, 3 low). Those that touch the methods of this note name fixed versions at or below 1.7.16, for example "OAuth state can be used as a Magic Link to sign in as another user" (critical, fixed in 1.7.7) and "Attacker's password keeps working after magic link or email OTP sign-in" (high, fixed in 1.6.22) [GH-ADV].

## The experiment

A throwaway project outside this repository. None of its code is on this branch.

- **Worker**: the two files of 1.8, plus `user.deleteUser` with both hooks, `socialProviders.google` with placeholder credentials, and the plugins `emailOTP`, `magicLink`, `passkey()`, `testUtils({ captureOTP: true })`. Wrangler file: `compatibility_date: "2026-12-22"`, no flags, one D1 binding `DB`, a variable `BETTER_AUTH_SECRET`.
- **Tables**: `migrations/0001_auth.sql` written by the CLI (1.5, way 2); `migrations/0002_app.sql` with one app table that references `user`.
- **Tests**: as in 9.2. Requests were built with `new Request("https://app.example.test/api/...")`, `Origin` set to the same origin, and a `cf-connecting-ip` header. Sessions were made to expire by changing `expiresAt` in D1.
- **Production-mode check**: `wrangler deploy --dry-run --outdir out`, then that output run unbundled through `createTestHarness`.
- **Client**: a Node script that imports `createAuthClient` from `better-auth/react`, with small stand-ins for `window`, `document` and `navigator.onLine`, and a replaced `fetch` that rejects, or answers a session, `null`, 401 or 500. The state was read from the store behind `useSession`. No browser and no React render were involved.

## Sources

Better Auth documentation (read as `docs/content/docs/**.mdx` at tag `v1.7.31`):

| Label | Page |
|---|---|
| BA-CF | https://www.better-auth.com/docs/guides/cloudflare |
| BA-DB | https://www.better-auth.com/docs/concepts/database |
| BA-CLI | https://www.better-auth.com/docs/concepts/cli |
| BA-HONO | https://www.better-auth.com/docs/integrations/hono |
| BA-SQLITE | https://www.better-auth.com/docs/adapters/sqlite |
| BA-DRIZZLE | https://www.better-auth.com/docs/adapters/drizzle |
| BA-SESS | https://www.better-auth.com/docs/concepts/session-management |
| BA-SEC | https://www.better-auth.com/docs/reference/security |
| BA-OPT | https://www.better-auth.com/docs/reference/options |
| BA-RL | https://www.better-auth.com/docs/concepts/rate-limit |
| BA-CLIENT | https://www.better-auth.com/docs/concepts/client |
| BA-BASIC | https://www.better-auth.com/docs/basic-usage |
| BA-OTP | https://www.better-auth.com/docs/plugins/email-otp |
| BA-ML | https://www.better-auth.com/docs/plugins/magic-link |
| BA-PK | https://www.better-auth.com/docs/plugins/passkey |
| BA-GOOGLE | https://www.better-auth.com/docs/authentication/google |
| BA-EP | https://www.better-auth.com/docs/authentication/email-password |
| BA-EMAIL | https://www.better-auth.com/docs/concepts/email |
| BA-USERS | https://www.better-auth.com/docs/concepts/users-accounts |
| BA-TEST | https://www.better-auth.com/docs/plugins/test-utils |
| BA-TEL | https://www.better-auth.com/docs/reference/telemetry |
| BA-MULTI | https://www.better-auth.com/docs/plugins/multi-session |
| BA-SCIM | https://www.better-auth.com/docs/plugins/scim |
| BA-CONTRIB | https://www.better-auth.com/docs/reference/contributing |
| BA-TREE | https://github.com/better-auth/better-auth/tree/v1.7.31/docs/content/docs |
| BA-CMP | https://github.com/better-auth/better-auth/compare/v1.7.31...main |

Better Auth source at tag `v1.7.31` (prefix `https://github.com/better-auth/better-auth/blob/v1.7.31/`):

| Label | File |
|---|---|
| SRC-DIALECT | `packages/kysely-adapter/src/dialect.ts` |
| SRC-D1 | `packages/kysely-adapter/src/d1-sqlite-dialect.ts` |
| SRC-TX | `packages/core/src/context/transaction.ts` |
| SRC-ENV | `packages/core/src/env/env-impl.ts` |
| SRC-ENVTEST | `packages/core/src/env/env-impl.test.ts` |
| SRC-CTX | `packages/better-auth/src/context/create-context.ts` |
| SRC-COOKIES | `packages/better-auth/src/cookies/index.ts` |
| SRC-PW | `packages/better-auth/src/crypto/password.ts` |
| SRC-SESSION | `packages/better-auth/src/api/routes/session.ts` |
| SRC-SIGNOUT | `packages/better-auth/src/api/routes/sign-out.ts` |
| SRC-INTERNAL | `packages/better-auth/src/db/internal-adapter.ts` |
| SRC-MIG | `packages/better-auth/src/db/get-migration.ts` |
| SRC-RL | `packages/better-auth/src/api/rate-limiter/index.ts` |
| SRC-OTP | `packages/better-auth/src/plugins/email-otp/index.ts` |
| SRC-OTPROUTES | `packages/better-auth/src/plugins/email-otp/routes.ts` |
| SRC-ML | `packages/better-auth/src/plugins/magic-link/index.ts` |
| SRC-ATOM | `packages/better-auth/src/client/session-atom.ts` |
| SRC-REFRESH | `packages/better-auth/src/client/session-refresh.ts` |
| SRC-BC | `packages/better-auth/src/client/broadcast-channel.ts` |
| SRC-REACT | `packages/better-auth/src/client/react/index.ts` |
| SRC-REDIRECT | `packages/better-auth/src/client/fetch-plugins.ts` |
| SRC-CLISTUB | `packages/cli/src/utils/cloudflare-virtual-modules.ts` |
| SRC-E2E | `e2e/smoke/test/fixtures/cloudflare/` (`wrangler.json`, `src/auth.ts`, `src/index.ts`, `test/*.test.ts`) |
| SRC-LICENSE | `LICENSE.md` |
| SRC-SECURITY | `SECURITY.md` |

GitHub, npm, Hono:

| Label | Source |
|---|---|
| GH-REPO | https://github.com/better-auth/better-auth (repository data and commit list, read through the GitHub API) |
| GH-ADV | https://github.com/better-auth/better-auth/security/advisories |
| GH-10976 | https://github.com/better-auth/better-auth/issues/10976 |
| GH-11346 | https://github.com/better-auth/better-auth/issues/11346 |
| GH-11483 | https://github.com/better-auth/better-auth/issues/11483 and https://github.com/better-auth/better-auth/pull/11490 |
| GH-11651 | https://github.com/better-auth/better-auth/issues/11651 |
| GH-12053 | https://github.com/better-auth/better-auth/issues/12053 and https://github.com/better-auth/better-auth/pull/13298 |
| GH-12448 | https://github.com/better-auth/better-auth/pull/12448 |
| GH-12451 | https://github.com/better-auth/better-auth/pull/12451 |
| GH-11207 | https://github.com/better-auth/better-auth/issues/11207 |
| GH-8860 | https://github.com/better-auth/better-auth/issues/8860 and https://github.com/better-auth/better-auth/pull/8685 |
| GH-6759 | https://github.com/better-auth/better-auth/issues/6759 |
| NPM-BA | https://registry.npmjs.org/better-auth |
| NPM-PK | https://registry.npmjs.org/@better-auth/passkey |
| NPM-AUTH | https://registry.npmjs.org/auth |
| NPM-UTILS | https://registry.npmjs.org/@better-auth/utils (version 0.5.3: `exports` in `package.json`, and `dist/password.node.mjs`) |
| NPM-VP | https://registry.npmjs.org/@cloudflare/vitest-plugin |
| NPM-POOL | https://registry.npmjs.org/@cloudflare/vitest-pool-workers |
| HONO-EX | https://hono.dev/examples/better-auth-on-cloudflare (history: https://github.com/honojs/website/commits/main/examples/better-auth-on-cloudflare.md) |

Cloudflare and Workbox (Cloudflare pages read in their Markdown form, `<url>index.md`):

| Label | Page |
|---|---|
| CF-BIND | https://developers.cloudflare.com/workers/runtime-apis/bindings/ |
| CF-NODE | https://developers.cloudflare.com/workers/runtime-apis/nodejs/ |
| CF-PROC | https://developers.cloudflare.com/workers/runtime-apis/nodejs/process/ |
| CF-BUNDLE | https://developers.cloudflare.com/workers/wrangler/bundling/ |
| CF-LIMITS | https://developers.cloudflare.com/workers/platform/limits/ |
| CF-SPA | https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/ |
| CF-D1MIG | https://developers.cloudflare.com/d1/reference/migrations/ |
| CF-D1SQL | https://developers.cloudflare.com/d1/sql-api/sql-statements/ |
| CF-D1FK | https://developers.cloudflare.com/d1/sql-api/foreign-keys/ |
| CF-RL | https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ |
| CF-VITEST | https://developers.cloudflare.com/workers/testing/vitest-integration/ |
| CF-VFIRST | https://developers.cloudflare.com/workers/testing/vitest-integration/write-your-first-test/ |
| CF-VCONF | https://developers.cloudflare.com/workers/testing/vitest-integration/configuration/ |
| CF-VAPI | https://developers.cloudflare.com/workers/testing/vitest-integration/test-apis/ |
| CF-TSERVER | https://developers.cloudflare.com/workers/testing/test-server/ |
| CF-EMAIL | https://developers.cloudflare.com/email-service/ |
| CF-EMAILSEND | https://developers.cloudflare.com/email-service/get-started/send-emails/ |
| CF-EMAILPRICE | https://developers.cloudflare.com/email-service/platform/pricing/ |
| WB-ROUTING | https://developer.chrome.com/docs/workbox/modules/workbox-routing |

Apple, WebKit, W3C, Google (section 5):

| Label | Page |
|---|---|
| AP-WWDC23 | https://developer.apple.com/videos/play/wwdc2023/10120/ ("What's new in web apps", transcript) |
| AP-SAF172 | https://developer.apple.com/documentation/safari-release-notes/safari-17_2-release-notes |
| AP-SAF18 | https://developer.apple.com/documentation/safari-release-notes/safari-18-release-notes |
| AP-SAF16 | https://developer.apple.com/documentation/safari-release-notes/safari-16-release-notes and https://developer.apple.com/documentation/safari-release-notes/safari-16_1-release-notes |
| AP-IPADOS17 | https://support.apple.com/en-us/118702 |
| WK-172 | https://webkit.org/blog/14787/webkit-features-in-safari-17-2/ |
| WK-13 | https://webkit.org/blog/9674/new-webkit-features-in-safari-13/ |
| WK-181849 | https://bugs.webkit.org/show_bug.cgi?id=181849#c3 |
| WK-318623 | https://bugs.webkit.org/show_bug.cgi?id=318623 |
| WK-325412 | https://bugs.webkit.org/show_bug.cgi?id=325412 |
| WK-SP693 | https://github.com/WebKit/standards-positions/issues/693 |
| G-POLICY | https://developers.google.com/identity/protocols/oauth2/policies |
| G-WEBSERVER | https://developers.google.com/identity/protocols/oauth2/web-server |

## Not verified

- **Anything on a deployed Worker.** All runs were local. That production mode is not detected on Cloudflare's network (1.4) rests on Cloudflare's documentation, Better Auth's source and the local run of the production bundle.
- **CPU time on Cloudflare** for any sign-in call, including password hashing with the `node:crypto` scrypt; the deployed start-up time; whether a code-based sign-in fits the 10 ms of Workers Free.
- **iPad, installed web app** (section 5): where a mail link to the app's own origin opens; whether a full-page redirect to Google and back stays in the app and keeps its cookies; whether Google allows sign-in from a Home Screen web app; that passkeys work there; whether a code from Mail is offered by the keyboard there. No device was used.
- **Passkeys end to end**: only the options endpoints were called; no real passkey response was checked in a Worker.
- **Google end to end**: only the first step. Google's consent-screen and verification requirements were not researched.
- **`hydrateSession` fed from an app-side copy**: not a documented use; tried on the store only, not in a React render.
- **The client in a real browser offline**: the experiment used stand-ins for `window` and `fetch`.
- **Drizzle on D1**: only the schema file was generated.
- Documented but not run: `advanced.database.joins` on D1, the cookie cache, `baseURL` with `allowedHosts` for preview host names, `advanced.backgroundTasks` with `waitUntil`, `getAuthHeaders` of the test plugin.
- Cloudflare's rate limiting binding inside Better Auth: no source shows it; not run.
- What a failure between the writes of a code-based sign-in leaves behind on D1 (1.6).
- How many D1 queries the start-up schema check and each sign-in call issue.
- Sending mail: no provider was tried.
- A `POST` through Wrangler's test harness with a matching `Origin` was refused as "Invalid origin" in the experiment; the cause was not found. The same requests passed in the Vitest runs.
- The documentation website itself was not read; the URLs in the sources list are the pages the repository's `.mdx` files are published as.
