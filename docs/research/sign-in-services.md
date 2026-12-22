# Sign-in services for Next.js

Research note. Facts only; no recommendation. Every source below was fetched on **2026-12-22**; that is the "date checked" for every claim. Numbers are as the vendor's page worded them on that day.

Question: which ways are there to add sign-in to a Next.js app on Vercel, and how do they compare on free tier, sign-in methods, where user records live, how hard it is to leave, and how a signed-in session reaches a server route that checks access to a file.

Method: pages were fetched and read through a summarising fetch tool, with verbatim quotes requested for numbers. Quoted strings below are the vendor's wording. Anything that could not be confirmed on a fetched page is listed under [Not verified](#not-verified) and is not stated as fact elsewhere.

## What exists

| Option | Kind | In Vercel Marketplace "Authentication" category |
|---|---|---|
| Auth.js (NextAuth.js) | Library, users in our database (database optional) | No (library) |
| Better Auth | Library, users in our database | No (library) |
| Clerk | Hosted service | Yes, native integration |
| Supabase Auth | Hosted service (part of a Supabase project) | Yes, native integration |
| Neon Auth ("Managed Better Auth") | Hosted Better Auth, data in our Neon Postgres | Yes, native integration |
| Auth0 | Hosted service | Yes, native integration |
| Descope | Hosted service | Yes, native integration |
| Sign in with Vercel | Vercel's own identity provider | Not a marketplace item; Vercel feature |

- The Marketplace category page listed five native integrations under Authentication: Clerk, Supabase, Neon, Auth0, Descope. The fetched page text (7,616 characters, read in full) ended each section with a "Show more integrations" link, so entries behind that link were not seen. Source: https://vercel.com/marketplace/category/authentication and https://vercel.com/marketplace?category=authentication
- **Sign in with Vercel** is not a general sign-in for end users: "For users to be able to use Sign in with Vercel in your application, they must have a Vercel account." It is an OAuth 2.0 / OpenID Connect provider (ID token, 1-hour access token, 30-day rotating refresh token). Source: https://vercel.com/docs/sign-in-with-vercel
- Native integrations are billed through Vercel, are "available on all plans", inject environment variables into the project, and belong to the Vercel team. "Uninstalling an integration automatically removes all associated products and their data." Source: https://vercel.com/docs/integrations/install-an-integration/product-integration
- The Next.js authentication guide (last updated 2026-12-03) lists these auth libraries: Auth0, Better Auth, Clerk, Descope, Kinde, Logto, NextAuth.js, Ory, Stack Auth, Supabase, Stytch, WorkOS. Kinde, Logto, Ory, Stack Auth, Stytch and WorkOS were not investigated here. Source: https://nextjs.org/docs/app/guides/authentication

## Comparison at a glance

| | Free tier and where it ends | Email link | Passkey | Google | Apple | User records live in |
|---|---|---|---|---|---|---|
| Auth.js | Free, open source. Costs are our own database and email sender | Yes; needs a database and an email provider | "experimental and not recommended for production use" | Yes | Yes | Our database (optional; cookie-only by default) |
| Better Auth | Framework "free and open source" (MIT). Costs are our own database and email sender | Yes (plugin); we send the email | Yes (plugin `@better-auth/passkey`) | Yes | Yes | Our database |
| Clerk | Hobby: "50,000 MRU limit per app"; above that Pro is required | Yes on free | Free plan: "No" (paid plan for production) | Yes; free plan "Up to 3" social connections | Yes; same limit | Clerk |
| Supabase Auth | Free: "50,000 monthly active users", "Limit of 2 active projects", paused "after 1 week of inactivity" | Yes | "experimental. The API may change without notice" | Yes | Yes | `auth` schema of the project's Postgres (hosted by Supabase) |
| Neon Auth | Free: "Up to 60k monthly active users per project" | Yes ("Magic Link" supported) | Not on the supported list | Yes | Yes | `neon_auth` schema of our Neon Postgres |
| Auth0 | Free: "Up to 25,000 monthly active users" | "Passwordless" included | Included | Yes (named on its social-providers page) | Not confirmed on pages read | Auth0 |
| Descope | Free Forever: "7,500 Monthly active users (MAUs)" | "Email Magic Links: Included" | "Biometrics / Passkeys: Included" | Yes (named on its OAuth page) | Not confirmed on pages read | Descope |

Sources for each cell are in the per-option sections.

## Costs that apply to every option

- **Apple sign-in** needs an Apple developer setup regardless of auth vendor. Apple: "To configure web authentication, you must create a Services ID and associate your website to an existing primary iOS, macOS, tvOS, or watchOS App ID enabled for Sign in with Apple." Enrollment type sets the URL limit ("If you're enrolled as an individual, you can register up to 10 website URLs"). Source: https://developer.apple.com/help/account/capabilities/configure-sign-in-with-apple-for-the-web
- Apple lists "Sign in with Apple" under the Developer Program's services and capabilities, and "The Apple Developer Program is 99 USD per membership year". Source: https://developer.apple.com/programs/whats-included/ . Apple's pages did not state in so many words that a free account cannot configure it (see Not verified).
- Clerk: "An Apple Developer account is required." Source: https://clerk.com/docs/guides/configure/auth-strategies/social-connections/apple
- Supabase: "you will need to obtain an Apple Developer account to enable the capability"; for the OAuth flow, "Apple requires you to generate a new secret key every 6 months using the signing key (.p8 file)." Source: https://supabase.com/docs/guides/auth/social-login/auth-apple
- **Email link** needs something that sends email. With the libraries we supply the sender. Supabase's built-in sender is not for production (below).
- **Google/Apple in production** use OAuth clients we register ourselves with Clerk, Better Auth and Auth.js; Neon's shared Google client is "for development only"; Descope's built-in Google app is for testing (sources in each section).

## Auth.js (NextAuth.js)

- **Status:** site banner: "The Auth.js project is now part of Better Auth." Footer: "Auth.js © Better Auth Inc. - 2026." Source: https://authjs.dev/
- Better Auth's announcement (dated September 22, 2025): existing users can continue "without disruption"; "we'll keep addressing security patches and urgent issues as they come up"; "we strongly recommend new projects to start with Better Auth" unless "there are some very specific feature gaps", naming stateless sessions without a database. Source: https://www.better-auth.com/blog/authjs-joins-better-auth
- **Cost:** "Free and open source." Source: https://authjs.dev/
- **Records:** "Auth.js integrations save sessions in a cookie by default. Therefore, setting up a database is optional." Official adapters include Prisma, Drizzle ORM, Neon, Supabase, pg and others. Source: https://authjs.dev/getting-started/database
- **Email link:** "a database is required for passwordless login to work as verification tokens need to be stored." Listed senders: Forward Email, Resend, Sendgrid, Nodemailer, Postmark, Loops, Mailgun. Source: https://authjs.dev/getting-started/authentication/email
- **Passkey:** "The WebAuthn / Passkeys provider is experimental and not recommended for production use." Listed support: `next-auth@5.0.0-beta.8` or above, `@auth/prisma-adapter@1.3.0` or above, `node@20.0.0` or above; needs an extra `Authenticator` table. Source: https://authjs.dev/getting-started/authentication/webauthn
- **Google / Apple:** both have provider pages; env vars `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET`, `AUTH_APPLE_ID`/`AUTH_APPLE_SECRET`. Sources: https://authjs.dev/getting-started/providers/google , https://authjs.dev/getting-started/providers/apple
- **Session:** default is JWT: an "encrypted JSON Web Token (JWE)" in an HttpOnly cookie, "encrypted with a secret key only known to the server"; no database lookup to read it. Database strategy: "A session ID is then saved in a `HttpOnly` cookie" and the server "will query the database for the data." Source: https://authjs.dev/concepts/session-strategies
- **Session in a server route:** wrap the Route Handler; the request carries `req.auth`:
  ```ts
  export const GET = auth(function GET(req) {
    if (req.auth) return NextResponse.json(req.auth)
    return NextResponse.json({ message: "Not authenticated" }, { status: 401 })
  })
  ```
  Next.js 16+ uses `proxy.ts` (`export { auth as proxy } from "@/auth"`); older versions use `middleware.ts`. "You should not rely on the proxy exclusively for authorization." Source: https://authjs.dev/getting-started/session-management/protecting
- **Leaving:** when a database adapter is used, the records are rows in our own database. Better Auth publishes a migration guide from NextAuth: https://www.better-auth.com/docs/guides/next-auth-migration-guide (linked from the announcement; the guide itself was not read).

## Better Auth

- **What it is:** "a framework-agnostic, universal authentication and authorization framework for TypeScript". Source: https://better-auth.com/docs/introduction
- **Cost:** "Better Auth is a free and open source project licensed under the MIT License." Source: https://github.com/better-auth/better-auth . The pricing page states "The Better Auth framework is free and open source"; the paid plans are for optional hosted infrastructure (Starter $0/month with one dashboard seat; Pro $20/month; Enterprise custom). Source: https://www.better-auth.com/pricing
- **Records:** "Better Auth requires a database to store user data." "You can easily configure Better Auth to use SQLite, PostgreSQL, or MySQL, and more!" A stateless mode exists "if you don't configure a database"; most plugins still need a database. Source: https://www.better-auth.com/docs/installation . Core tables: `user`, `session`, `account`, `verification`. Source: https://www.better-auth.com/docs/concepts/database
- **Email link:** magic-link plugin; "The `sendMagicLink` function is called to send the magic link to the user's email" (we implement the sending). Default expiry "`300` seconds (5 minutes)". Source: https://www.better-auth.com/docs/plugins/magic-link
- **Passkey:** plugin `@better-auth/passkey`. "The plugin require a new table in the database to store passkey data." `rpID`: "A unique identifier for your website based on your auth server origin." Source: https://www.better-auth.com/docs/plugins/passkey . Table `passkey` fields include `publicKey`, `userId`, `credentialID`, `counter`, `deviceType`, `backedUp`, `transports`, `aaguid`. Source: https://raw.githubusercontent.com/better-auth/better-auth/main/docs/content/docs/plugins/passkey.mdx
- **Google / Apple:** both supported. "To enable a social provider, you need to provide `clientId` and `clientSecret` for the provider." "Better Auth recognizes a returning OAuth account by its stable `(providerId, accountId)` key." Source: https://www.better-auth.com/docs/concepts/oauth
- **Passwords (if used):** "Better Auth uses `scrypt` to hash passwords." A custom algorithm can be set. Source: https://www.better-auth.com/docs/authentication/email-password
- **Session:** "The session is stored in a cookie and is sent to the server on every request"; the `session_token` cookie is "the server-side session identifier" for a row in the session table. Sessions expire after 7 days by default. An optional cookie cache is "a short-lived, signed cookie" that avoids a database query per request. Source: https://www.better-auth.com/docs/concepts/session-management
- **Session in a server route:** the auth handler is mounted at `/app/api/auth/[...all]/route.ts`; server code calls
  ```ts
  const session = await auth.api.getSession({
      headers: await headers()
  })
  ```
  In proxy/middleware the docs recommend to "only check for the existence of a session cookie"; `getSessionCookie` does not validate. Next.js 16+ uses `proxy.ts` with the Node.js runtime, where "full session validation with database checks" is possible. Sources: https://www.better-auth.com/docs/integrations/next , https://www.better-auth.com/docs/installation
- **Leaving:** all records (users, OAuth account links, password hashes, passkey public keys) are rows in our own database. Passkeys are bound to the `rpID` we configure.

## Clerk

- **Free tier:** Hobby: "50,000 MRU limit per app". "A Monthly Retained User is a user who returns to your app in a given month at least 24 hours after signing up." "Once you exceed 50,000 monthly retained users you will be required to upgrade to the Pro plan", with "a one-month grace period to upgrade so your application keeps running." Pro: "$25/mo" or "$20/mo billed annually", "50,000 MRU included per app (Additional $0.02/mo each; volume discounts available)". Source: https://clerk.com/pricing
- **Free-plan feature limits** (same page): Passkeys "No"; MFA "No"; remove Clerk branding "No"; social connections "Up to 3"; email links "Yes"; custom domain included.
- **Via Vercel Marketplace:** "Plans starting at $0"; "Billing is managed through Vercel." Source: https://vercel.com/marketplace/clerk . "The pricing for plans and add-ons purchased through the Vercel Marketplace is the same". Installing provisions a Clerk account, an organization and an application, and syncs `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`. Production domains "can only be changed from the installed integration's settings in Vercel." "Vercel-managed Applications cannot be moved out of the Clerk Integration." Source: https://clerk.com/docs/guides/development/integrations/platforms/vercel-marketplace
- **Email link:** "Users receive an email with a link to sign in." "email links expire after 10 minutes". Source: https://clerk.com/docs/guides/configure/auth-strategies/sign-up-sign-in-options
- **Passkey:** "This feature requires a paid plan for production use, but all features are free to use in development mode." "Users can only create passkeys after signing up". Passkeys "cannot be used across different domains." Same source.
- **Google / Apple:** "For _development instances_, Clerk uses preconfigured shared OAuth credentials and redirect URIs." "For _production instances_, you must provide custom credentials." For Apple: "You must generate and provide your own Apple Services ID, Apple Private Key, Apple Team ID, and Apple Key ID". Source: https://clerk.com/docs/guides/configure/auth-strategies/social-connections/apple
- **Production needs:** "You will need to have a domain you own." "You will need to be able to add DNS records on your domain." "Users don't copy over either: a production instance starts with none." Source: https://clerk.com/docs/guides/development/deployment/production
- **Records:** held by Clerk; reached through its Frontend API (hosted "on a subdomain of your application (e.g., `clerk.example.com`) via a CNAME record") and Backend API. Source: https://clerk.com/docs/guides/how-clerk-works/overview
- **Session:** "The session token is a short-lived token that is stored in the `__session` cookie, which is set on your app's domain." "Expiration: 60 seconds". "The client token is a long-lived token that is stored in the `__client` cookie, which is set on your FAPI domain." Backends "cryptographically verify" it; "verifying the JWT doesn't require interacting with a database." Same source. Manual verification reads the token "from either `__session` cookie for a same-origin request" or the `Authorization` header; passing `jwtKey` "performs networkless authentication." Source: https://clerk.com/docs/guides/sessions/manual-jwt-verification.md
- **Session in a server route:** `auth()` works "on the server-side, such as in Server Components, Route Handlers, and Server Actions" and "Requires clerkMiddleware() to be configured."
  ```tsx
  const { isAuthenticated, redirectToSignIn, userId } = await auth()
  if (!isAuthenticated) return redirectToSignIn()
  ```
  Source: https://clerk.com/docs/reference/nextjs/app-router/auth
- **Leaving — export:**
  - Dashboard: instance Settings, "User exports", "Export users"; CSV that "includes the users' password digests". Allowed for "Anyone whose workspace Role can manage an instance's configuration." Source: https://clerk.com/docs/guides/development/migrating/export-from-clerk.md
  - "A [user export from the Clerk Dashboard] includes each user's password digest, password hasher, and TOTP secret." "The Dashboard CSV doesn't include metadata." Source: https://clerk.com/docs/guides/development/migrating/clerk-to-clerk
  - CLI `clerk migrate export clerk` / Backend API (`GetUserList`, "Each request returns up to 500 users"): includes metadata but "can't include password digests, because the Backend API doesn't return them." "No export includes backup codes." Source: https://clerk.com/docs/guides/development/migrating/export-from-clerk.md
  - Clerk-to-Clerk import: "The import omits backup codes, Organizations, sessions, social accounts, passkeys, Web3 wallets, and profile images." Source: https://clerk.com/docs/guides/development/migrating/vercel
- **Leaving — Vercel-managed app specifically:** "You can't transfer it to another workspace." "Vercel controls its billing, its production domain, and its deletion." Deleting the Clerk resource permanently deletes the app and its users. "Don't uninstall the Clerk integration instead. That deletes the Vercel-managed workspace and every app in it." Source: https://clerk.com/docs/guides/development/migrating/vercel

## Supabase Auth

- **Free tier:** "50,000 monthly active users"; "Limit of 2 active projects."; "Free projects are paused after 1 week of inactivity."; "500 MB database size"; "1 GB file storage". Pro "from $25/month" with "100,000 monthly active users (then $0.00325 per MAU)". Social OAuth providers, custom SMTP server, anonymous sign-ins and basic MFA are "Included" on Free. Source: https://supabase.com/pricing
- **MAU** counts "the number of distinct users who sign in or refresh their token during the billing cycle." Over quota on Free: "you will get a notification to your billing email address and put under a grace period." Source: https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users
- **Past the grace period:** "If you continue to exceed the limits, service restrictions will apply." Listed restrictions include pausing projects, read-only database, and returning 402 for API requests. Source: https://supabase.com/docs/guides/platform/billing-faq
- **Via Vercel Marketplace:** "Through the Marketplace, Vercel bills you for your Supabase usage". "Pricing for databases created through the Vercel Marketplace is identical to pricing for databases created directly in Supabase." "Projects can only be created from the Vercel dashboard." "Custom domains aren't supported." The Vercel listing says "Plans starting at $0" and "Handle your invoices via Vercel instead of Supabase." (https://vercel.com/marketplace/supabase). Organizations are removed "only when you delete all their projects and then uninstall the Vercel Marketplace integration." The page describes no transfer to a direct account. Source: https://supabase.com/docs/guides/integrations/vercel-marketplace
- **Methods:** password, magic link, one-time password, social sign-in, SSO, phone. Source: https://supabase.com/docs/guides/auth . Social providers listed include Apple and Google. Source: https://supabase.com/docs/guides/auth/social-login
- **Email link — sender:** default SMTP: "Currently this value is set to 2 messages per hour."; "Supabase Auth will refuse to deliver messages to addresses that are not part of the project's team."; "The default SMTP service is provided as best-effort only and intended for the following non-production use cases". "We urge all customers to set up a custom SMTP server for all other use cases." With custom SMTP set in the dashboard the limit becomes 30 messages per hour (adjustable). Source: https://supabase.com/docs/guides/auth/auth-smtp
- **Passkey:** "Passkey support is experimental. The API may change without notice." Requires "`@supabase/supabase-js` v2.105.0 and later". RP ID is "the bare domain name for your application". "Changing the RP ID makes every existing passkey unusable for sign-in, and users will need to register a new one." Source: https://supabase.com/docs/guides/auth/passkeys
- **Records:** Auth stores "user data and other Auth information in a special schema" of the project's Postgres. Source: https://supabase.com/docs/guides/auth . "you can query the `auth.users` and `auth.identities` tables via the `SQL Editor` tab to extract all users."; "You can then export the results as CSV." Source: https://supabase.com/docs/guides/auth/managing-user-data
- **Passwords (if used):** "Supabase Auth uses bcrypt"; "The hash is stored in the `encrypted_password` column of the `auth.users` table." Source: https://supabase.com/docs/guides/auth/password-security
- **Session:** package `@supabase/ssr`. "Server-Side Rendering (SSR) with Supabase requires cookie-based session storage." Cookie `sb-<project_ref>-auth-token`. Source: https://supabase.com/docs/guides/auth/server-side/nextjs
- **Session in a server route** (same source): "Use `getClaims` to protect pages and user data."
  ```ts
  const { data } = await supabase.auth.getClaims()
  const user = data?.claims
  ```
  `getClaims()` verifies the JWT locally against cached public keys when the project uses asymmetric signing keys (default for new projects); "On projects still using a symmetric secret, it calls the Auth server instead." `getUser()` always calls the Auth server. "*Never* trust `supabase.auth.getSession()` inside server code such as Proxy." The Proxy (`proxy.ts`, or `middleware.ts` on Next.js 15 and earlier) refreshes expired tokens.
- **Leaving:** "all tables in the auth schema—including users and their hashed passwords" can be migrated; "users do not need to reset or recreate their passwords after migration." Each project has its own signing key; with a different key "existing tokens will become invalid" (users sign in again). With the new signing-keys system you "can't export the current key." Source: https://supabase.com/docs/guides/troubleshooting/migrating-auth-users-between-projects

## Neon Auth (Managed Better Auth)

- **What it is:** "Managed Better Auth is a managed authentication service built on Better Auth." "It stores users, sessions, and OAuth configuration in your database under the neon_auth schema". Source: https://neon.com/docs/auth/overview
- **Free tier:** Neon Free: Auth "Up to 60k monthly active users per project"; database "100 CU-hours/project", "1 GB/project, 20 GB account total", scale to zero "Always enabled on Free (suspends after 5 min, cannot be turned off)". Launch and Scale: up to 1M MAU per project. No per-MAU price is listed. Source: https://neon.com/pricing
- **Methods (supported list):** "Email & password", "Social OAuth (Google, GitHub, Vercel, Microsoft, Apple, Discord)", "Email OTP", "Magic Link", "Phone Number", "JWT", "Admin", "Organization" (partial). "MFA support" is "Coming soon"; "Other plugins" are "Based on demand". Passkey is not on the list. Supported frameworks include Next.js. Source: https://neon.com/docs/auth/roadmap
- **Version / limits:** runs Better Auth 1.7.12; plugin support is "A supported subset (see the roadmap)"; AWS regions only; not available with IP Allow or Private Networking. Email: built-in provider, custom SMTP, or webhooks. Source: https://neon.com/docs/auth/about
- **Google:** "Google sign-in uses Neon's shared Google client by default. It's for development only, so don't use it in production." Source: https://neon.com/docs/auth/overview
- **Via Vercel Marketplace:** billing is "handled entirely inside Vercel." Auth is on by default when a database is created from Vercel and "provisions Managed Better Auth"; preview branches get their own users and sessions. Injected variables include `DATABASE_URL`, `NEON_AUTH_BASE_URL`. Source: https://neon.com/docs/guides/vercel-managed-integration . The Vercel listing says "Plans starting at $0" and mentions a Free Plan. Source: https://vercel.com/marketplace/neon
- **Session in a server route:** package `@neon/auth`; `import { createNeonAuth } from '@neon/auth/next/server';`, configured with `NEON_AUTH_COOKIE_SECRET`; server code calls
  ```tsx
  const { data: session } = await auth.getSession();
  ```
  The `auth` instance is for "server components, server actions, and API routes"; route protection uses `auth.middleware({...})` in `proxy.ts` (`middleware.ts` before Next.js 16). Source: https://neon.com/docs/auth/quick-start/nextjs-api-only
- **Leaving:** "You can't transfer a project out of a Vercel-managed organization." The documented path is copying the database (Import Data Assistant under 10 GB, `pg_dump`/`pg_restore`, or logical replication) into a Neon-managed organization and reconnecting. Source: https://neon.com/docs/guides/vercel-managed-integration . The docs give no steps for pointing self-hosted Better Auth at the existing `neon_auth` tables (see Not verified).

## Auth0 and Descope (marketplace entries, checked less deeply)

- **Auth0 Free:** "Up to 25,000 monthly active users"; "Unlimited Social Connections"; passwordless and passkeys included; one custom domain with "credit card verification required for custom domains"; MFA not available on Free. Lowest paid plan "Essentials — from $35/month" (at the 500 MAU tier). Source: https://auth0.com/pricing
- **Auth0 export:** data is "available through the Management API at any time", except password hashes: "You can still request this information by opening a support ticket." "This operation is not available for our Free subscription tier." Source: https://auth0.com/docs/troubleshoot/customer-support/manage-subscriptions/export-data
- **Auth0 social:** the social-providers page names Google and Facebook and says "ensure you register developer keys for your selected provider"; Apple is not mentioned on that page. Source: https://auth0.com/docs/authenticate/identity-providers/social-identity-providers
- **Auth0 session in a server route:** package `@auth0/nextjs-auth0`; `const session = await auth0.getSession();`. The session is an encrypted cookie keyed by `AUTH0_SECRET` (changing it causes `JWEDecryptionFailed` for old cookies). "Required proxy - All authentication functionality goes through `proxy.ts`", which also mounts `/auth/*` routes. Source: https://auth0.com/docs/quickstart/webapp/nextjs
- **Auth0 on Vercel:** the listing says only "Free and paid plans available." Source: https://vercel.com/marketplace/auth0
- **Descope Free Forever:** "7,500 Monthly active users (MAUs)"; email magic links, passkeys and social login included; "You must move to the Pro tier if your app hits any of the limits." Pro "Starts at" $249/mo with 10,000 MAUs. Source: https://www.descope.com/pricing
- **Descope social:** the OAuth page names Google, Facebook and GitHub; Apple is not mentioned on that page. Google "comes with a built-in" Descope OAuth app meant for testing, capped at 100 logins per month; "All other providers require your own OAuth application." Source: https://docs.descope.com/auth-methods/oauth
- **Descope session:** package `@descope/nextjs-sdk` (subpaths `/client`, `/server`); "The Descope Next.js SDK's middleware support requires **Next.js 13 or later**"; the session token is a JWT. The page read showed only the client hook `useSession`, not a Route Handler call. Source: https://docs.descope.com/getting-started/nextjs
- **Descope export:** as summarised by a site search of Descope's docs (pages not fetched in full): users export through the Backend API's Search Users endpoint; password hashes are not returned by the API and require contacting Descope Support for a CSV. Pages: https://docs.descope.com/management/user-management/user-exporting , https://docs.descope.com/migrate/custom
- **Descope on Vercel:** the listing shows two products labelled "Free": "Descope MCP Auth" and "Descope User Auth" ("Add auth to full-stack apps"). Source: https://vercel.com/marketplace/descope

## How a session reaches a server route (summary)

Next.js guidance that applies to all options: "Treat Route Handlers with the same security considerations as public-facing API endpoints, and verify if the user is allowed to access the Route Handler." "While Proxy can be useful for initial checks, it should not be your only line of defense in protecting your data." Proxy "uses the Node.js runtime". Source: https://nextjs.org/docs/app/guides/authentication

| Option | Cookie | Call in the Route Handler | What the check costs |
|---|---|---|---|
| Auth.js | Encrypted JWT (default) or session id | `auth(...)` wrapper, `req.auth` | JWT: decrypt locally. Database strategy: one database query |
| Better Auth | `session_token` | `auth.api.getSession({ headers: await headers() })` | Database query; optional signed cookie cache avoids it |
| Clerk | `__session` (60-second JWT) on our domain | `await auth()`; needs `clerkMiddleware()` | Local signature verification |
| Supabase | `sb-<project_ref>-auth-token` | `supabase.auth.getClaims()` | Local with asymmetric keys; Auth-server call with a symmetric secret or with `getUser()` |
| Neon Auth | Cookie, secret `NEON_AUTH_COOKIE_SECRET` | `auth.getSession()` | Not stated on the page read |
| Auth0 | Encrypted session cookie (`AUTH0_SECRET`) | `auth0.getSession()`; `proxy.ts` required | Not stated on the page read |
| Descope | Session JWT; cookie details not on the page read | Not shown on the page read | Not stated on the page read |

None of the pages read describes per-file access rules; each call above returns the session or user identity to the route's own code. Sources as in each section.

## Leaving (summary by credential type)

| | Email-link users | Google / Apple users | Passkeys | Password hashes |
|---|---|---|---|---|
| Auth.js, Better Auth | Rows in our database | Rows in our database; our OAuth client | Rows in our database; bound to our RP ID | In our database (Better Auth: scrypt) |
| Clerk | Email addresses export (CSV / API) | Clerk's own import "omits ... social accounts"; production OAuth client is ours | Clerk's own import omits passkeys | Dashboard CSV only; not via API or CLI |
| Supabase | `auth.users` via SQL / dump | `auth.identities` via SQL / dump | Experimental feature; export not documented on pages read | bcrypt in `auth.users.encrypted_password`; migrates with the schema |
| Neon Auth | `neon_auth` schema in our Postgres | Same schema; shared Google client is dev-only | Not supported | In our Postgres |
| Auth0 | Management API | Management API | not checked | Support ticket; not on Free tier |
| Descope | Backend API (Search Users) | not checked | not checked | Via Descope Support only (search summary) |

Marketplace-specific exits: a Vercel-managed Clerk app cannot be transferred (users must be exported and imported into another Clerk app); a Vercel-managed Neon project cannot be transferred (data is copied out); Supabase's marketplace page describes deletion and uninstall but no transfer. Sources as cited in each section.

## Not verified

- Whether a free (non-Program) Apple account can configure Sign in with Apple for the web. Apple's pages list it under Developer Program capabilities and state the 99 USD price, but no fetched page says outright that the paid membership is required.
- Clerk: the password hashing algorithm in the dashboard export (the pages name a "password hasher" column but not the algorithm); whether a non-Clerk system can reuse Clerk's exported social-account identifiers or passkeys (only Clerk-to-Clerk import behaviour is documented); whether `*.vercel.app` domains are refused for production; how Clerk sends email-link emails and whether that has limits on the free plan.
- Clerk and Supabase free plans obtained through the Vercel Marketplace: both vendors say pricing is the same, but neither marketplace page lists the free-plan limits itself.
- Supabase: whether `supabase db dump` includes the `auth` schema by default; whether passkey credentials are stored in a table that migrates with the `auth` schema; whether the "Custom domains aren't supported" limitation of marketplace projects affects the passkey RP ID or the OAuth consent screen.
- Neon Auth: beta/GA status (not stated on the pages read); whether the Neon Free plan can be selected through the Vercel Marketplace; limits of the built-in email provider; whether self-hosted Better Auth can take over the `neon_auth` tables in place; whether the session check queries the database.
- Better Auth: the exact column holding the password hash (field lists are rendered client-side); whether the passkey plugin is marked stable (the page gives no status label).
- Auth.js: current release status of `next-auth` v5 (the WebAuthn page still cites `5.0.0-beta.8` as a minimum).
- Auth0 and Descope: Apple as a provider (not named on the pages read; Auth0's provider catalogue page rendered only "Loading"); whether exported social identifiers or passkeys work elsewhere; Descope's server-side session call and cookie; Descope export details (taken from a search summary, not a full page read); what the session check costs for either; which plan limits apply when installed through Vercel (listings give no limits).
- For every hosted service: whether Google/Apple user identifiers and passkeys keep working after a move to another system. No fetched page states this.
- The Marketplace authentication list may be longer than the five native integrations seen: entries behind "Show more integrations" were not readable.
- Vercel's own plan terms (for example, what its free plan permits) were out of scope and not checked.
