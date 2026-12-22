# Databases for accounts and synced data

Research notes. Facts only, no recommendation. Every source was fetched on **2026-12-22**; prices and limits are what the linked page said that day. Pages were read through an automated fetch-and-extract tool, so check a number against its link before relying on it. Items that could not be confirmed are listed under [Not verified](#not-verified).

**Question.** Which managed databases suit a Next.js app on Vercel that stores accounts, each user's exercises and practice routines (small JSON records that reference each other), and later practice log entries? What does each cost at the bottom end, how does it connect from serverless functions, how hard is it to leave, and which offer a ready way to sync rows to a store in the browser for offline use?

## 1. What Vercel itself offers

- Vercel's own storage products are Blob (files), Global Config (settings) and Runtime Cache. Databases come from the Marketplace: "provision a database through Vercel Marketplace". [Vercel storage overview](https://vercel.com/docs/storage)
- Vercel Postgres is called "deprecated" in Neon's integration guide. [Neon: Vercel-managed integration](https://neon.com/docs/guides/vercel-managed-integration)
- Marketplace storage is on all Vercel plans. A native integration gives provisioning from the Vercel dashboard or `vercel install <name>`, credentials injected as environment variables, and "Unified billing: Pay for storage resources through your Vercel account". [Marketplace storage](https://vercel.com/docs/marketplace-storage)
- "Uninstalling an integration automatically removes all associated products and their data." Resources can be transferred between Vercel teams for integrations that support it; the page describes no transfer to a direct provider account. [Add a native integration](https://vercel.com/docs/integrations/install-an-integration/product-integration)
- Storage integrations listed as **native** on 2026-12-22 (the list ended with "Show more integrations", so it may be incomplete): Neon, AWS, Upstash, Supabase, Redis, Nile, MotherDuck, Mixedbread Search, Convex, Prisma Postgres, Turso, MongoDB Atlas. Listed as **external** (connect an account you hold elsewhere): among others Azure Cosmos DB, Couchbase Capella, DataStax Astra DB, Hasura, Pinecone, TiDB Cloud, Tinybird, Xata. [Marketplace, storage category](https://vercel.com/marketplace/category/storage)
- The dashboard's database browser (query editor, data editor, schema view) supports AWS Aurora Postgres, Neon, Prisma Postgres, Supabase, Redis and Upstash Redis. [Marketplace storage](https://vercel.com/docs/marketplace-storage)

## 2. Comparison at a glance

| Provider | On Vercel | Engine | Free tier ends at | Idle behaviour on free | Free backups | Export |
| --- | --- | --- | --- | --- | --- | --- |
| Neon | native | Postgres | 1 GB/project, 100 CU-hours/project/month, 5 GB transfer | compute suspends after 5 min, wakes in "a few hundred milliseconds" | 6 h restore window (1 GB cap), 1 manual snapshot | `pg_dump` |
| Supabase | native | Postgres | 500 MB database, 5 GB egress, 2 active projects | project paused after 7 days of low activity, manual resume | none | `pg_dump` / `supabase db dump` |
| Prisma Postgres | native | Postgres 17 | 200,000 operations/month, 2 GB | "no cold starts" | no daily backups; 12 h point-in-time recovery | not documented on pages read |
| Nile | native | Postgres | 1 GB, 50 million query tokens | "the db never pauses" | none | not read |
| AWS Aurora DSQL | native (billed by AWS) | Postgres-compatible | 100,000 DPUs and 1 GB per month | scales to zero | not read | not read |
| Turso | native | SQLite (libSQL / Turso) | 5 GB, 500 M rows read, 10 M rows written per month | archived after 10 days of inactivity, manual unarchive | 1 day point-in-time restore | SQLite file |
| Upstash Redis | native | Redis (key-value) | 250 MB, 500K commands/month, 1 database | not stated | not stated | RDB file |
| MongoDB Atlas | native | MongoDB (documents) | 512 MB | paused after 30 days with no connections | private preview only | not read |
| Convex | native | Convex's own document store | 0.5 GB, 1M function calls/month | not stated | 2 manual backups, kept 7 days | ZIP export |
| Cloudflare D1 | not on Vercel | SQLite | 5 GB total, 500 MB/database, 5M rows read/day, 100K rows written/day | no compute billing when idle | 7 days Time Travel | `.sql` dump |
| Firebase Firestore | not on Vercel | Firestore (documents) | 1 GiB, 50K reads/day, 20K writes/day | not read | not read | not read |
| PlanetScale | not on Vercel listing read | Postgres or Vitess | no free plan; Postgres from $5/month | n/a | not read | not read |

Sources for each cell are in the provider sections below.

## 3. Providers on the Vercel Marketplace

### Neon (Postgres)

- **Free plan.** $0. 100 projects; "100 CU-hours/project" per month; compute "Up to 2 CU (8 GB RAM)"; storage "1 GB/project, 20 GB account total"; 10 branches per project; 5 GB public network transfer per month; Neon Auth up to 60,000 MAU per project. [Neon pricing](https://neon.com/pricing), [Neon plans](https://neon.com/docs/introduction/plans)
- **Where it ends.** CU-hours used up: compute is suspended until the next billing period or an upgrade, and connections (including `pg_dump`) fail. Transfer used up: compute suspended, HTTP 402. Storage full: compute stays up and `pg_dump` still works, but writes that grow storage fail. "Your data isn't deleted when limits are hit." [Neon plans](https://neon.com/docs/introduction/plans)
- **Idle and cold start.** Compute "automatically scales to zero after 5 minutes"; "For Neon Free plan users, this setting is fixed"; paid plans can disable it. A suspended compute "reactivates automatically within a few hundred milliseconds". [Scale to zero](https://neon.com/docs/introduction/scale-to-zero)
- **Compute sizes.** Smallest compute is 0.25 CU (1 GB RAM). [Manage computes](https://neon.com/docs/manage/computes)
- **First paid plan (Launch).** "no monthly minimum"; $0.106 per CU-hour; $0.35 per GB-month storage; instant restore $0.20 per GB-month, window up to 7 days. [Neon pricing](https://neon.com/pricing)
- **Connecting from serverless.** The serverless driver "queries Neon over HTTP or WebSockets instead of TCP"; HTTP is the default for single queries and non-interactive transactions. [Serverless driver](https://neon.com/docs/serverless/serverless-driver). A PgBouncer pooler in transaction mode is reached by adding `-pooler` to the host, accepts up to 10,000 client connections, and is described for "web and serverless apps"; migrations, `pg_dump` and logical replication need the direct string. [Connection pooling](https://neon.com/docs/connect/connection-pooling)
- **Regions.** AWS us-east-1, us-east-2, us-west-2, eu-central-1 (Frankfurt), eu-west-2 (London), ap-southeast-1, ap-southeast-2, sa-east-1. Azure regions are deprecated. "You cannot change the region" of an existing project. [Regions](https://neon.com/docs/introduction/regions)
- **Backups.** Free: 6-hour restore history capped at 1 GB of changes, 1 manual snapshot, no backup schedules. Launch: up to 7 days, 100 snapshots, schedules. "`pg_dump` works on any plan". [Backups](https://neon.com/docs/postgres/backup-restore/backups.md)
- **On Vercel.** Billed on the Vercel invoice. Injects `DATABASE_URL` (pooled), `DATABASE_URL_UNPOOLED`, `PG*` and legacy `POSTGRES_*` variables. Each Git branch with a preview deployment gets a database branch `preview/<git-branch>`. [Neon: Vercel-managed integration](https://neon.com/docs/guides/vercel-managed-integration)
- **Leaving.** `pg_dump`/`pg_restore` work on any plan. A project cannot be transferred out of a Vercel-managed Neon organization; the documented route is to copy the data into a new project in a Neon-managed organization (Import Data Assistant under 10 GB, `pg_dump`/`pg_restore`, or logical replication). Uninstalling the integration deletes the Vercel-managed organization "including all projects and data". A deleted database is recoverable for 7 days. [Neon: Vercel-managed integration](https://neon.com/docs/guides/vercel-managed-integration)
- **Logical replication** (needed by the sync engines in section 5). "available to all Neon users". [Logical replication guide](https://neon.com/docs/guides/logical-replication-guide). Enabling sets `wal_level` to `logical` for the whole project and "Once changed, it cannot be reverted". While a subscriber is connected the compute "does not scale to zero". Subscribers must use the direct connection string. [Logical replication in Neon](https://neon.com/docs/guides/logical-replication-neon), [Scale to zero](https://neon.com/docs/introduction/scale-to-zero)

### Supabase (Postgres plus auth, storage, realtime, REST API)

- **Free plan.** "500 MB database size (Shared CPU • 500 MB RAM)"; 50,000 monthly active users; 5 GB egress; 1 GB file storage; "Limit of 2 active projects"; Realtime 200 concurrent connections and 2 million messages per month. [Supabase pricing](https://supabase.com/pricing)
- **Where it ends.** Over the database-size quota, requests return HTTP 402; the quota is measured per organization as an average daily size over the billing period. It does not put the database into read-only mode. [Database size](https://supabase.com/docs/guides/platform/database-size)
- **Idle.** "Supabase pauses Free Plan projects that show low activity over a 7-day period". Resuming is a manual step in the dashboard; there is "a 1-year window to restore the project". Paused projects do not count toward the two-project limit. [Free project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [Billing on Supabase](https://supabase.com/docs/guides/platform/billing-on-supabase)
- **First paid plan (Pro).** "from $25/month", with 8 GB disk per project, 100,000 MAU, 250 GB egress and $10/month compute credits; projects in a Pro organization are not paused. [Supabase pricing](https://supabase.com/pricing)
- **Connecting from serverless.** Supavisor pooler in transaction mode (port 6543): "Use it for serverless and edge functions"; no prepared statements. Direct connections are IPv6 unless the IPv4 add-on is bought. The Data API (REST/GraphQL through `supabase-js`) needs no Postgres client and requires Row Level Security policies. [Connecting to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres)
- **Regions.** 17 AWS regions including Frankfurt, Ireland, London, Paris, Zurich, Stockholm, four in the US, Canada, São Paulo, and five in Asia-Pacific. "Once you select a region for your project, you cannot change it." [Regions](https://supabase.com/docs/guides/platform/regions)
- **Backups.** Free: none ("We recommend that free tier plan projects regularly export their data using the Supabase CLI `db dump` command"). Pro: daily, 7 days. Point-in-time recovery is a paid add-on from about $100/month for 7 days. [Backups](https://supabase.com/docs/guides/platform/backups)
- **On Vercel.** Billed by Vercel; pricing "matches direct Supabase pricing". Syncs `POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, `SUPABASE_URL`, key variables and `NEXT_PUBLIC_*` variants. Projects can only be created from the Vercel dashboard; custom domains are not supported. [Supabase: Vercel Marketplace](https://supabase.com/docs/guides/integrations/vercel-marketplace)
- **Leaving.** "Postgres is the core of Supabase"; the direct connection is the one documented for `pg_dump`. The Data API, Auth and Realtime are Supabase services separate from the Postgres connection (derived from the product list on the pricing page, not a quoted statement). The page read does not say whether a Vercel-created organization can be moved to a direct Supabase organization. [Migrating to Supabase from Postgres](https://supabase.com/docs/guides/platform/migrating-to-supabase/postgres), [Connecting to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres), [Supabase: Vercel Marketplace](https://supabase.com/docs/guides/integrations/vercel-marketplace)
- **Logical replication.** "on by default" on Supabase per PowerSync's setup guide. [PowerSync: database setup](https://docs.powersync.com/installation/database-setup)

### Prisma Postgres (Postgres 17)

- **Free plan.** "200,000 database operations a month", 2 GB per workspace, up to 50 databases, no credit card. At the limit, "its databases stop accepting queries until the next calendar month or an upgrade", with a one-time 24-hour grace period; no data is deleted. Billing is per operation, not per compute hour. [Prisma pricing](https://www.prisma.io/pricing), [Vercel listing](https://vercel.com/marketplace/prisma)
- **Idle.** "It has no cold starts, so the first query after an idle period does not wait for the database to wake up." [Prisma Postgres overview](https://www.prisma.io/docs/postgres/introduction/overview)
- **First paid plan (Starter).** $10/month, 1M operations then $8 per million, 10 GB then $2 per GB. [Prisma pricing](https://www.prisma.io/pricing)
- **Connecting.** Direct TCP (`db.prisma.io:5432`), a PgBouncer pooler on every plan, and a serverless driver over HTTP. [Prisma Postgres overview](https://www.prisma.io/docs/postgres/introduction/overview)
- **Regions.** "six regions", not named on the listing. [Vercel listing](https://vercel.com/marketplace/prisma)
- **Backups.** Free: no daily backups, 12-hour point-in-time recovery. Starter: daily, 7-day retention, 24-hour point-in-time recovery. [Prisma Postgres overview](https://www.prisma.io/docs/postgres/introduction/overview)
- **Leaving.** "based on PostgreSQL v17" with a direct TCP connection string; the pages read describe `pg_dump` only for importing.

### Turso (SQLite)

- **Free plan.** 5 GB storage, 500 million rows read and 10 million rows written per month, 100 databases, 3 GB of syncs per month, point-in-time restore 1 day. [Turso pricing](https://turso.tech/pricing)
- **Where it ends.** A query over the limits fails with the `BLOCKED` error code (the page describes this for its Starter and Scaler plans). A query without index support counts one row read per table row scanned. [Usage and billing](https://docs.turso.tech/help/usage-and-billing)
- **Idle.** "Databases get archived after 10 days of inactivity for users on a free plan"; restored with `turso group unarchive <group-name>`. This comes from a CLI reference page only; the pricing page does not mention archiving and says "Idle databases cost only storage". [CLI: group unarchive](https://docs.turso.tech/cli/group/unarchive.md), [Turso pricing](https://turso.tech/pricing)
- **First paid plan (Developer).** $4.99/month billed yearly; 9 GB, 2.5 billion rows read, 25 million rows written, point-in-time restore 10 days. [Turso pricing](https://turso.tech/pricing)
- **Connecting from serverless.** SQL over HTTP with `@tursodatabase/serverless` ("works everywhere `fetch` is available") or `@libsql/client/web`. `@tursodatabase/serverless` has no ORM support yet; `@libsql/client` supports Drizzle and Prisma. An in-function local replica for Vercel (`@tursodatabase/vercel-experimental`) is in beta. Variables: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`. [Turso with Vercel](https://docs.turso.tech/integrations/vercel.md), [TypeScript SDK](https://docs.turso.tech/sdk/ts/reference)
- **Regions.** Six AWS locations: Tokyo, Mumbai, Ireland, Virginia, Ohio, Oregon. [API: list locations](https://docs.turso.tech/api-reference/locations/list.md)
- **Backups.** Point-in-time recovery: Free 24 hours, Developer 10 days. A restore creates a new database. [Point-in-time recovery](https://docs.turso.tech/features/point-in-time-recovery.md)
- **Leaving.** `turso db export` "exports a snapshot ... to a local SQLite file"; the file "may not contain the latest changes". [CLI: db export](https://docs.turso.tech/cli/db/export.md)

### Others on the Marketplace

- **Nile (Postgres for multi-tenant apps).** Free: 1 GB storage, 50 million query tokens, unlimited databases, "No, the db never pauses", no backups. Pro $15/month. [Nile pricing](https://www.thenile.dev/pricing)
- **AWS (Aurora PostgreSQL, Aurora DSQL, DynamoDB).** Offered through Vercel, but "All billing is handled directly through AWS". New customers get "$100 in free credits" valid six months. [Vercel listing](https://vercel.com/marketplace/aws). Aurora DSQL: "your first 100,000 DPUs and 1 GB of storage are free" each month; "1M DPUs cost $8 in US East (Ohio)"; "usage automatically scales to zero". [Aurora DSQL pricing](https://aws.amazon.com/rds/aurora/dsql/pricing/)
- **Upstash Redis (key-value store, Redis-compatible).** Free: 250 MB, 500K commands per month, 10 GB bandwidth, 1 database. Over the monthly command limit the client gets "ERR max requests limit exceeded". Pay-as-you-go: $0.20 per 100K commands, $0.25 per GB. Connects over HTTP REST with `@upstash/redis` (`KV_REST_API_URL`, `KV_REST_API_TOKEN`); a `REDIS_URL` is also injected. A Vercel-managed Upstash account is paid and managed from the Vercel dashboard. Databases have a primary region and optional read regions; the pages read do not list the regions. Daily backup can be switched on with 1 or 3 days retention; which plans include it is not stated. Export: "Your database will be exported as an RDB file". No sync to a browser store was found. [Upstash Redis pricing](https://upstash.com/pricing/redis), [Max requests limit](https://upstash.com/docs/redis/troubleshooting/max_requests_limit), [Vercel integration](https://upstash.com/docs/redis/howto/vercelintegration), [Get started](https://upstash.com/docs/redis/overall/getstarted), [Backup](https://upstash.com/docs/redis/features/backup), [Import/export](https://upstash.com/docs/redis/howto/importexport)
- **MongoDB Atlas (documents).** Free M0: 512 MB, 500 connections, 100 operations per second; "Atlas automatically pauses Free clusters after 30 days of inactivity where there are zero connections"; backups on the free tier are a private preview. Flex tier: $0.01/hour, up to $30/month. [MongoDB pricing](https://www.mongodb.com/pricing), [Free cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/)
- **Convex (own document database with server functions and live queries).** Free: 1M function calls, 0.5 GB database storage, 1 GB egress, 1 to 6 developers; hard caps on Free, overage rates on Starter. Professional $25 per developer per month. Regions: US East at standard price; Ireland, Sydney and Canada at 1.3x. Free/Starter keep up to two manual backups for 7 days; scheduled backups need the paid plan. Export is a ZIP file via `npx convex export`. The backend is open source under FSL Apache 2.0 and can be self-hosted. Not a SQL engine. [Convex pricing](https://www.convex.dev/pricing), [Regions](https://docs.convex.dev/production/regions.md), [Backup and restore](https://docs.convex.dev/database/backup-restore.md), [Export](https://docs.convex.dev/database/import-export/export.md), [Self-hosting](https://docs.convex.dev/self-hosting.md)

## 4. Outside the Marketplace

- **Cloudflare D1 (SQLite).** Free: 5 million rows read per day, 100,000 rows written per day, 5 GB total, 500 MB per database, 10 databases; over the daily limit "you will not be able to run queries against D1". No egress charges; no compute billing when idle. Time Travel restore: 7 days free, 30 days paid. Export: `wrangler d1 export` produces a `.sql` file. The pages read mention the REST API only for import and export, not for querying from outside Cloudflare Workers. [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [D1 import and export](https://developers.cloudflare.com/d1/best-practices/import-export-data/)
- **Firebase Firestore (documents).** Free quota: 1 GiB stored, 50,000 reads, 20,000 writes and 20,000 deletes per day, 10 GiB outbound per month, for one database per project. [Firestore quotas](https://firebase.google.com/docs/firestore/quotas). Built-in offline persistence on the web: off by default, when enabled it caches documents locally and pushes local changes on reconnect, last write wins; Chrome, Safari and Firefox only. [Firestore offline data](https://firebase.google.com/docs/firestore/manage-data/enable-offline)
- **PlanetScale (Postgres or Vitess).** The pricing page lists no free plan. Cheapest Postgres: single node PS-5 at $5/month (1/16 vCPU, 512 MiB), or $15/month with two replicas. [PlanetScale pricing](https://planetscale.com/pricing)
- **InstantDB (browser-first database with offline sync).** Its site carries the banner "Instant is sunsetting. Services will continue until August 31st, 2027", and the pricing page says new signups are closed. [instantdb.com](https://www.instantdb.com/), [InstantDB pricing](https://www.instantdb.com/pricing)

## 5. Syncing rows to a store in the browser

### First-party sync

| Provider | What exists | Offline writes | Status and cost |
| --- | --- | --- | --- |
| Neon | Neon Realtime: live SQL queries pushed to the client with delta sync; React hook `useLiveQuery`; "local offline persistence" is mentioned only via the TanStack DB integration | not confirmed on the page | Beta; "free during the beta"; Postgres 18 or 19; four regions (incl. eu-central-1, us-east-1); enabling turns on logical replication permanently |
| Supabase | Realtime: Broadcast, Presence, Postgres Changes for connected clients | page mentions no offline support or local persistence | included in plan quotas |
| Turso | `@tursodatabase/sync-wasm`: a SQLite database in the browser (OPFS) with explicit `push()` and `pull()` against Turso Cloud; conflicts are "last push wins" | yes, writes are local until pushed | free plan includes 3 GB of syncs per month; Developer 10 GB then $0.35/GB |
| Firestore | offline persistence in the web SDK | yes, last write wins | within the Firestore quota |
| Convex | live queries and optimistic updates | docs index has no offline or local-first page | within plan |
| Prisma Postgres, Nile, Upstash, D1 | none found on the pages read | n/a | n/a |

Sources: [Neon Realtime overview](https://neon.com/docs/realtime/overview.md); [Supabase Realtime](https://supabase.com/docs/guides/realtime); [Turso sync usage](https://docs.turso.tech/sync/usage), [Turso sync-wasm example](https://raw.githubusercontent.com/tursodatabase/turso/main/examples/javascript/sync-wasm-vite/README.md), [Turso in the browser, 2025-10-08](https://turso.tech/blog/introducing-turso-in-the-browser), [Turso pricing](https://turso.tech/pricing); [Firestore offline data](https://firebase.google.com/docs/firestore/manage-data/enable-offline); [Convex docs index](https://docs.convex.dev/llms.txt).

Caveats stated for Turso's browser sync: the example README warns the database token "will be bundled into your client-side code"; the package needs `SharedArrayBuffer`, so the site must send COOP/COEP headers (on Vercel via `vercel.json`); each database file is locked to one worker, so the same database cannot be used from multiple browser tabs. [sync-wasm example](https://raw.githubusercontent.com/tursodatabase/turso/main/examples/javascript/sync-wasm-vite/README.md), [Turso in the browser](https://turso.tech/blog/introducing-turso-in-the-browser)

### Third-party sync engines that sit on Postgres

PowerSync, Electric and Zero each read from Postgres through **logical replication**, and each runs as its own service next to the database (PowerSync Service, the Electric sync service, `zero-cache`). Each one's connection requirements are listed under its heading. For scale: a Vercel Function invocation is terminated after at most 300 s on Hobby and 800 s on Pro (1800 s in beta). [Vercel Functions limits](https://vercel.com/docs/functions/limitations)

**PowerSync**
- Replicates from Postgres (Supabase, Neon, AWS RDS, PlanetScale, Xata and others named), MongoDB, MySQL (beta) into a SQLite database inside the app. [Database setup](https://docs.powersync.com/installation/database-setup)
- Web SDK: reads and writes go to local SQLite, "enabling offline-first PWAs". Local writes are queued and sent by the app's own uploader: "Uploads go to your backend, not to the PowerSync Service". Multi-tab sharing needs shared workers, which are unavailable by default on Android, iOS and Safari. [JavaScript Web SDK](https://docs.powersync.com/client-sdk-references/javascript-web)
- Cloud Free: "Up to 2 GB data synced / month", 500 MB hosted, 50 peak concurrent clients; "Free projects are deactivated after 1 week of inactivity" (instances with no deploys or client connections for over 7 days are deprovisioned; restarting re-syncs all users). Pro "From $49/month". A self-hosted open edition exists. [PowerSync pricing](https://www.powersync.com/pricing), [Usage and billing](https://docs.powersync.com/resources/usage-and-billing)
- On Neon: "its replication connection keeps the compute active, so it never scales to zero". On Supabase: logical replication is on by default; on an idle project WAL can grow while PowerSync is connected, "especially on Free plan projects with a small disk". [Database setup](https://docs.powersync.com/installation/database-setup), [Supabase + PowerSync](https://docs.powersync.com/integration-guides/supabase-+-powersync)

**Electric**
- "a read-path sync engine for Postgres" that syncs data "into local clients over HTTP"; clients include a TypeScript client, TanStack DB and PGlite. Open source; self-hosted as "an Elixir web service, packaged using Docker". [Electric intro](https://electric.ax/docs/intro), [Deployment](https://electric.ax/docs/guides/deployment)
- "Electric does not do write-path sync." Writes go through the app's own API; offline writes are an application-side pattern (optimistic state, or a local PGlite database). [Writes guide](https://electric.ax/docs/guides/writes)
- Needs Postgres 14+, logical replication, a role with `REPLICATION`, and a direct connection. Supabase and Neon are named as supported hosts. [Deployment](https://electric.ax/docs/guides/deployment), [Electric with Neon](https://electric.ax/docs/integrations/neon)
- Electric Cloud, pay as you go: "$1 per 1M writes", "$0.1 per GB-month" retention, "Under $5/mo waived"; Pro $249/month. [Electric pricing](https://electric.ax/pricing)

**Zero (Rocicorp)**
- "Zero is generally available and fully-supported" (1.0, March 2026). "Cloud Zero full public availability" is listed as planned for 2026 (page read on 2026-12-22; no hosted pricing was found on the pages read). [Zero status](https://zero.rocicorp.dev/docs/status)
- Zero "does not support offline writes"; reads keep working from synced data, writes are rejected once disconnected (default after 1 minute). [Zero offline](https://zero.rocicorp.dev/docs/offline)
- Needs Postgres 15+ with `wal_level = logical`. Neon: supported, but zero-cache holds a connection so the database keeps running and is billed for that time. Supabase: supported; needs the direct connection, and "You may need an IPv4 address, which requires the Pro plan and costs an extra $4/month". [Connecting to Postgres](https://zero.rocicorp.dev/docs/connecting-to-postgres)

### A client-side library that talks to Supabase directly

**RxDB (client-side database with a Supabase replication plugin)**
- Does not use logical replication; it works against a Supabase table and Supabase Realtime.
- "two-way synchronization between your RxDB collections and a Supabase (Postgres) table", "Offline-first with resumable, incremental sync"; the page's setup uses browser storage such as localStorage or IndexedDB. Each table needs a text primary key, a modification timestamp column, a soft-delete boolean column, and Realtime enabled. [RxDB Supabase replication](https://rxdb.info/replication-supabase.html)

### What a standing replication connection costs on Neon (derived, not quoted)

A sync service that stays connected keeps a Neon compute awake. At the minimum size of 0.25 CU, a full month is about 0.25 × 730 = 182 CU-hours, against a free allowance of 100 CU-hours per project. On the Free plan the allowance therefore lasts about 100 / 0.25 = 400 hours (roughly 17 days) of continuous running, after which the plans page says compute is suspended until the next billing period. At the Launch rate of $0.106 per CU-hour a full month is about $19. Inputs: [Neon pricing](https://neon.com/pricing), [Neon plans](https://neon.com/docs/introduction/plans), [Manage computes](https://neon.com/docs/manage/computes), [Scale to zero](https://neon.com/docs/introduction/scale-to-zero).

## Not verified

- Whether the plans Vercel sells for Neon, Turso, Prisma Postgres, Upstash, Nile and Convex are identical to the direct plans. Only Supabase's docs state that Marketplace pricing matches direct pricing. The Vercel listing pages for Neon and Supabase show only "Plans starting at $0"; the Turso listing did not render for the fetch tool.
- Whether a Vercel-created Supabase organization, or Vercel-provisioned Turso, Prisma, Upstash, Nile or Convex resources, can be moved to a direct account without a dump and restore. Only Neon documents this (answer: no transfer, copy the data).
- The full list of native storage integrations (the Marketplace page was truncated).
- Neon's page that explicitly names the Free plan as allowing logical replication. The guide says "available to all Neon users"; the plans page does not mention it.
- Turso: the browser sync package's maturity label, and how a browser client is meant to authenticate without shipping a database token. No docs page for browser sync was found (`docs.turso.tech/sync/turso-cloud` returned 404; the npm page returned 403). Also whether an archived free database is woken automatically by a request.
- Supabase: how long a resume from pause takes; behaviour of the free plan when egress is exceeded.
- Prisma Postgres: named regions; a documented export path.
- Upstash: what happens when the free data-size limit is exceeded; whether free databases are removed for inactivity; the region list; which plans include backups.
- The Vercel Marketplace listing pages could not be rendered in a browser (no browser was available to the research run), so plan names and regions offered inside Vercel's install dialog were not seen for any provider.
- Whether PowerSync requires a direct (non-pooled) Postgres connection, and whether Zero does on Neon; the pages read state this only for Electric, for Zero on Supabase, and (from Neon's side) for all logical replication subscribers.
- Aurora DSQL, DynamoDB, Nile, MongoDB Atlas: connection method from serverless functions, regions, and export were not read in detail.
- PowerSync service licence and RxDB plugin licence (free or premium).
- Electric Cloud's pricing page meters "writes to a durable stream"; how that maps to Postgres row changes was not stated on the page.
- Cloudflare D1: querying from a Vercel function over the REST API was not documented on the pages read.
