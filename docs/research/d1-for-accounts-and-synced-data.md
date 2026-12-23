# D1 for accounts and synced data

Research ticket. Facts only, no recommendation. Every source was fetched on **2026-12-23** unless a line says otherwise; prices and limits are what the linked page said that day.

**Question.** Does Cloudflare D1 suit a small app's accounts (managed by an auth library), each user's synced records (JSON documents of a few KB, tens to hundreds per user), later practice-log entries, and a record of who has paid? The app is a React single-page app served as static assets by one Cloudflare Worker on the Workers Paid plan, with `/api/*` handled by the Worker.

How to read the citations:

- Text in "quotes" is copied from the cited page.
- **(table)** marks a number read from a table on the cited page.
- **(source code)** marks something read from a public repository, a published package or npm registry metadata, not from documentation.
- **(inference)** marks a conclusion drawn from the cited facts that no source states outright.
- **(earlier research)** marks a fact carried over from the two earlier research files (fetched 2026-12-22) and not fetched again: `docs/research/databases-for-accounts-and-synced-data.md` on branch `research/databases-for-accounts-and-synced-data`, and `docs/research/server-functions-on-cloudflare.md` on branch `research/server-functions-on-cloudflare`.

How the pages were read: every `developers.cloudflare.com` docs and changelog page below was read as raw Markdown (the page URL plus `index.md`), not through a summarising tool. The REST API reference and the two blog posts were read as HTML with the tags stripped. Nothing was built, deployed or run against a Cloudflare account.

## Where the repo stands today

- `wrangler.jsonc` describes an assets-only Worker (no `main`, no bindings) and ends with `"previews": {}` under the comment "Empty: previews use the settings above."
- `package.json` has `wrangler ^4.176.2`, `vite ^8.4.3`, `vitest ^5.1.2`, and a `deploy` script `npm run build && wrangler deploy`. There is no `@cloudflare/vite-plugin` and no Worker test package.
- `vite.config.ts` sets `test.environment: 'jsdom'`.
- Latest versions on npm on 2026-12-23 **(source code)**: `wrangler` 4.177.0; `@cloudflare/vite-plugin` 2.2.3 (`latest`) and 1.72.3 (`latest-1`); `@cloudflare/vitest-plugin` 1.13.2; `vitest` 5.1.2.

## 1. Limits and prices

### Plan table (Workers Free | Workers Paid)

All **(table)** from `https://developers.cloudflare.com/d1/platform/pricing/` and `https://developers.cloudflare.com/d1/platform/limits/`:

| | Free | Paid |
| --- | --- | --- |
| Rows read | 5 million / day | First 25 billion / month included + $0.001 / million rows |
| Rows written | 100,000 / day | First 50 million / month included + $1.00 / million rows |
| Storage | 5 GB (total) | First 5 GB included + $0.75 / GB-mo |
| Maximum database size | 500 MB | 10 GB |
| Maximum storage per account | 5 GB | 1 TB |
| Databases per account | 10 | 1,000,000; first 100,000 included, then $0.10 per database per month |
| Queries per Worker invocation | 50 | 1000 |
| Time Travel (point-in-time recovery) | 7 days | 30 days |

Same on both plans, all **(table)** from the limits page:

| Limit | Value |
| --- | --- |
| Maximum string, `BLOB` or table row size | 2,000,000 bytes (2 MB) |
| Maximum SQL statement length | 100,000 bytes (100 KB) |
| Maximum bound parameters per query | 100 |
| Maximum columns per table, and per query result | 100 |
| Maximum SQL query duration | 30 seconds |
| Maximum query result size | 50 MB |
| Maximum Time Travel restore operations | 10 restores per 10 minutes (per database) |
| Maximum file import (`d1 execute`) size | 5 GB |
| Maximum bindings per Workers script | Approximately 5,000 |

### What the numbers mean

- "Note that the 10 GB limit of a D1 database cannot be further increased." The per-account maximum "can be increased by request on Workers Paid and Enterprise plans." — limits page
- Cloudflare's stated way past 10 GB is more databases: "D1 is designed for horizontal scale out across multiple, smaller (10 GB) databases, such as per-user, per-tenant or per-entity databases." — limits page
- "Limits for individual queries (listed above) apply to each individual statement contained within a batch statement." The 30 seconds are the exception in the other direction: "Requests to Cloudflare API must resolve in 30 seconds. Therefore, this duration limit also applies to the entire batch call." — limits page
- "The Queries per Worker invocation limit is an exception: a `db.batch()` call counts as a single query against it, not one query per statement. For example, a batch containing 2,000 statements executes in a single Worker invocation, while issuing 2,000 individual queries in one invocation fails with `Too many API requests by single Worker invocation`." — limits page
- "You can open up to six connections (to D1) simultaneously for each invocation of your Worker." — limits page
- The 50 MB result limit "takes effect on 2026-11-04"; import and export through the REST API are exempt. — limits page, `https://developers.cloudflare.com/changelog/post/2026-10-30-query-result-size-limit/`
- The statement limit counts SQL text, not bound values: "If one large value makes an `INSERT` exceed the [100,000-byte SQL statement limit], splitting rows cannot help. This can also affect D1 exports. In a restore script, bind the values instead of including them as SQL literals". — `https://developers.cloudflare.com/d1/best-practices/import-export-data/`
- Only ordered (`?NNN`) and anonymous (`?`) parameters are supported: "Currently, D1 only supports Ordered ( `?NNNN`) and Anonymous ( `?`) parameters." — `https://developers.cloudflare.com/d1/worker-api/prepared-statements/`

### How usage is counted and billed

All from `https://developers.cloudflare.com/d1/platform/pricing/`:

- "You are not billed for hours or capacity units. If you are not running queries against your database, you are not billed for compute."
- "Rows read measure how many rows a query reads (scans), regardless of the size of each row." A filter on an unindexed column "is still required to read (scan) more rows to determine which subset to return."
- "Row size or the number of columns in a row does not impact how rows are counted. A row that is 1 KB and a row that is 100 KB both count as one row."
- "Indexes will add an additional written row when writes include the indexed column, as there are two rows written: one to the table itself, and one to the index."
- "Storage is based on gigabytes stored per month, and is based on the sum of all databases in your account. Tables and indexes both count towards storage consumed."
- "There are no data transfer (egress) or throughput (bandwidth) charges for data accessed from D1."
- "Free daily usage limits reset at 00:00 UTC. Monthly included usage resets based on your monthly subscription renewal date".
- Queries from the dashboard and the command line are billed too: "any queries you run against your remote database – whether from the dashboard, `cf`, or Wrangler" "count as either reads or writes."
- "An empty database consumes approximately 12 KB of storage."
- Over the limits on Free: "When your account hits the daily read and/or write limits, you will not be able to run queries against D1." This has been enforced since 2026-09-01; the error text is "Your account has exceeded D1's free tier daily row write limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue." — `https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/`
- Over the included amounts on Paid: "You will be billed for the additional reads, writes and storage".
- The Workers Paid plan itself is "a minimum charge of $5 USD per month for an account"; its pricing page lists D1 with the same table: "D1 is available on both the Workers Free and Workers Paid plans." — `https://developers.cloudflare.com/workers/platform/pricing/`
- Compute around the query is Workers time: "Workers querying D1 and computing results: for example, serializing results into JSON and/or running queries, are billed per [Workers pricing], in addition to your D1 specific usage." — D1 pricing page

### Size of this app against the limits (derived, not quoted)

Taking 1 MB of stored data per user (for example 250 records of 4 KB, indexes and account rows not counted): the 5 GB included on Workers Paid holds about 5,000 such users, and one 10 GB database about 10,000. Beyond 5 GB the storage price is $0.75 per GB-month, so a full 10 GB database costs about $3.75 per month in storage. Inputs: D1 pricing and limits pages. **(inference)**

## 2. What the sync design needs

### 2.1 A conditional update, and how the Worker learns whether a row changed

- Cloudflare documents this exact pattern. "Because D1 does not support interactive `BEGIN`/`COMMIT` transactions, running a `SELECT` to check a precondition followed by a separate `UPDATE` creates a race condition: two concurrent requests can both pass the check before either write commits." The answer given: "check the condition and write in the same `UPDATE ... WHERE ... RETURNING ...` statement. D1 applies the check and the write together. If the `UPDATE` matches no rows, [`first()`] returns `null`." — `https://developers.cloudflare.com/d1/best-practices/query-d1/#conditional-atomic-updates`
- The documented example is `UPDATE accounts SET balance = balance - ? WHERE id = ? AND balance >= ? RETURNING id, balance`, run with `.bind(...).first()`, followed by `if (result === null)` returning HTTP 409. — same page
- `first()` "returns the first row of the query result as an object. This does not return any metadata." It returns `null` "If the query returns no rows." — `https://developers.cloudflare.com/d1/worker-api/prepared-statements/#first`
- `run()` returns a `D1Result` with `success`, `meta` and `results`. The `meta` fields that bear on this, copied with the page's own comments — `https://developers.cloudflare.com/d1/worker-api/return-object/`:

  ```js
  changes: number, // the number of changes made to the database
  last_row_id: number, // the last inserted row ID, only applies when the table is defined without the `WITHOUT ROWID` option
  changed_db: boolean, // true if something on the database was changed
  rows_read: number, // the number of rows read (scanned) by this query
  rows_written: number // the number of rows written by this query
  ```

- `meta.changes` is the field Cloudflare's own examples test. In the idempotent-insert example a batch result is read as `created: (insertResult.meta.changes ?? 0) === 1`. — `https://developers.cloudflare.com/d1/best-practices/retry-queries/`
- `meta.rows_written` is a billing count and does not tell whether the target row changed: an index adds "an additional written row when writes include the indexed column". **(inference)** from the two definitions. — D1 pricing page
- Types in `@cloudflare/workers-types` 5.20261217.1: `D1Meta` has `changes: number`, `changed_db: boolean`, `last_row_id: number`, `rows_read: number`, `rows_written: number` as required fields; `run<T>()` returns `Promise<D1Result<T>>`; `first<T>()` returns `Promise<T | null>`. **(source code)** — `https://unpkg.com/@cloudflare/workers-types@5.20261217.1/index.d.ts`
- "`results` is empty for write operations such as `UPDATE`, `DELETE`, or `INSERT`." and "`D1PreparedStatement::run` is functionally equivalent to `D1PreparedStatement::all`, and can be treated as an alias." — `https://developers.cloudflare.com/d1/worker-api/prepared-statements/#run`
- `RETURNING` also works on inserts: with `ON CONFLICT(idempotency_key) DO NOTHING RETURNING idempotency_key`, "`RETURNING` yields the key only when D1 inserts the row." — retry-queries page
- Errors are exceptions, not result flags: "D1's [`stmt.`] and [`db.`] methods throw an [Error object] whenever an error occurs." — `https://developers.cloudflare.com/d1/observability/debug-d1/`

### 2.2 Several statements that succeed or fail together

- There are no interactive transactions. "D1 manages transactions for you. It rejects SQL transaction control statements such as `BEGIN`, `COMMIT`, `END`, `ROLLBACK`, `SAVEPOINT`, `RELEASE`, and `ROLLBACK TO` when you execute them through a Worker binding or the D1 REST API." — `https://developers.cloudflare.com/d1/sql-api/sql-statements/#transactions`
- `db.batch()` is the atomic unit: it "Sends multiple SQL statements in one call to D1, reducing network round trips. D1 runs the statements in order in one [SQLite transaction] and commits them together. If a statement fails or D1 cannot commit the transaction, none of the changes in the batch take effect." — `https://developers.cloudflare.com/d1/worker-api/d1-database/#batch`
- It takes an array of prepared statements and returns "An array of `D1Result` objects" where "Each object is in the array position corresponding to the array position of the initial [`D1Database::prepare`] statement". Signature: `batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>`. — same page; **(source code)** workers-types as above
- A conditional update that matches nothing does not fail the batch: "An `UPDATE` whose `WHERE` clause matches no rows still succeeds. It does not cause D1 to roll back the batch." — same page
- What does roll a batch back is an error such as a failed constraint. In Cloudflare's order example, with `balance INTEGER NOT NULL CHECK (balance >= 0)` and a foreign key, "If the account does not exist or the debit would make its balance negative, a constraint fails and D1 rolls back the batch." — same page
- So in a batch of `[conditional UPDATE, INSERT of a log row]`, the insert still runs and commits when the update matched no rows, unless a constraint or the SQL of the second statement prevents it. **(inference)** from the two quotes above.
- For logic that must branch on a read inside the transaction, the docs point away from D1: "If your code needs to branch on the result of a read within the same transaction, consider a SQLite-backed Durable Object." — query-d1 page
- Triggers exist and run inside the same write: the balance-credit example defines `CREATE TRIGGER apply_balance_credit AFTER INSERT ON balance_credits BEGIN UPDATE accounts ... END;`. — retry-queries page
- The SQL function allowlist that the D1 docs link to contains `changes`, `total_changes` and `last_insert_rowid`. **(source code)** — `https://github.com/cloudflare/workerd/blob/4c42a4a9d3390c88e9bd977091c9d3395a6cd665/src/workerd/util/sqlite.c%2B%2B#L269`, linked from the SQL statements page
- Failure midway has one ambiguous case, the lost reply: "D1 may commit a write even if your application times out waiting for it or you abort a D1 REST API request. A dropped connection or a `5xx` response can also leave you unsure whether D1 committed the write." The documented remedy is an idempotency key in a `UNIQUE` column. — retry-queries page
- Writes are not retried for you: "D1 automatically retries read-only queries up to two more times when it encounters a retryable error." "Write queries are not retried automatically." — retry-queries page, debug-d1 page
- "The D1 binding does not accept a per-query timeout or `AbortSignal`." — d1-database page
- `exec()` is not a transaction: "If an error occurs, an exception is thrown with the query and error messages, execution stops and further statements are not executed." and "Only use this method for maintenance and one-shot tasks". — `https://developers.cloudflare.com/d1/worker-api/d1-database/#exec`

### 2.3 Concurrency and consistency

- One writer, one queue: "Each individual D1 database is inherently single-threaded, and processes queries one at a time." "Each individual D1 database is backed by a single [Durable Object]." — limits page
- Throughput follows from that: "If your average query takes 1 ms, you can run at most 1,000 queries per second." "Write queries like `INSERT` or `UPDATE` can take several milliseconds for SQL duration". — limits page
- Under load requests wait, then fail: "A database that receives too many concurrent requests will first attempt to queue them. If the queue becomes full, the database will return an ["overloaded" error]". The errors are `D1 DB is overloaded. Requests queued for too long.` and `D1 DB is overloaded. Too many requests queued.` — limits page, debug-d1 page
- Without read replication everything goes to one place: "When using D1 without read replication, D1 routes all queries (both read and write) to a specific database instance in [one location in the world], known as the primary database instance". — `https://developers.cloudflare.com/d1/best-practices/read-replication/`
- Two simultaneous conditional updates on the same row and version therefore run one after the other on the primary; the second finds the version already changed and matches no rows. **(inference)** from "processes queries one at a time" and the conditional-update section.
- A read that follows a write on a database without read replication is served by the same primary that committed the write. **(inference)** No docs sentence names the consistency level of plain `env.DB` calls; see the *Not verified* section.
- How a write becomes durable, from Cloudflare's blog (2025-04-10): "D1 is implemented on top of SQLite-backed Durable Objects running on top of Cloudflare's Storage Relay Service." The leader "synchronously replicates the entries to 5 durability followers on servers in different datacenters. When a quorum (at least 3 out of 5) of the durability followers acknowledge that they have safely stored the data, the leader allows SQLite's write queries to commit". — `https://blog.cloudflare.com/d1-read-replication-beta/`
- Read replication is opt-in and still marked Beta in the docs sidebar on 2026-12-23. "Read replication can be enabled at the database level in the Cloudflare dashboard." The last changelog entry about it is "D1 Read Replication Public Beta" of 2025-04-10; no entry announces general availability. — read-replication page, `https://developers.cloudflare.com/changelog/product/d1/`
- With replication on, replicas lag: "D1 asynchronously replicates changes from the primary database instance to all read replicas. This means that at any given time, a read replica may be arbitrarily out of date." "All write queries are still forwarded to the primary database instance." — read-replication page
- Replicas are only used through the Sessions API: "To use read replication, you have to use the D1 Sessions API, otherwise all queries will continue to be executed only by the primary database." — d1-database page
- Sessions API: `env.DB.withSession(<constraint or bookmark>)` returns an object with `prepare()`, `batch()` and `getBookmark()`. `"first-primary"` "Directs the first query in the Session (whether read or write) to the primary database instance."; `"first-unconstrained"` is the default; a bookmark string starts "a new Session from at least the provided `bookmark`." — `https://developers.cloudflare.com/d1/worker-api/d1-database/#withsession`
- What a session guarantees: "D1 read replication offers [sequential consistency]. D1 creates a global order of all operations which have taken place on the database", including "**Read my own writes**: If you write to the database, all subsequent reads will see the write." — read-replication page
- "Sessions API works with databases that do not have read replication enabled, so it is safe to run code with Sessions API even after disabling read replication." "Sessions API is only available via the [D1 Worker Binding] and not yet available via the REST API." — read-replication page
- Replicas cost nothing extra: "you don't pay extra storage or compute costs for read replicas." — read-replication page

### 2.4 A scheduled cleanup on the same Worker

- "Cron Triggers allow users to map a cron expression to a Worker using a [`scheduled()` handler]". The handler is `async scheduled(controller, env, ctx)` on the same default export as `fetch`. "Cron Triggers execute on UTC time." — `https://developers.cloudflare.com/workers/configuration/cron-triggers/`
- Wrangler config: `"triggers": { "crons": ["*/3 * * * *", "0 15 1 * *"] }`. "If a Worker is managed with Wrangler, Cron Triggers should be exclusively managed through the [Wrangler configuration file]." — same page
- Expressions have five fields plus Quartz-like extensions; weekdays run "1 = Sunday to 7 = Saturday". — same page
- Changes take time: "adding a new Cron Trigger, updating an old Cron Trigger, or deleting a Cron Trigger may take several minutes (up to 15 minutes) to propagate". — same page
- Removing: "To disable a Cron Trigger, set `crons = []`. Commenting out the `crons` key will not disable a Cron Trigger." — `https://developers.cloudflare.com/workers/wrangler/configuration/#triggers`
- Limits (Free | Paid), **(table)** — `https://developers.cloudflare.com/workers/platform/limits/`:
  - Cron Triggers per account: 5 | 1,000
  - CPU time per Cron Trigger: 10 ms | "5 min (default: 30 seconds) for intervals under 1 hour", "15 min for intervals of 1 hour or more"
  - Wall time: "Scheduled Workers have a maximum wall time of 15 minutes per invocation."
- Price: no separate charge is listed. The pricing page's own example of an hourly Cron Trigger counts it as "720 requests/month" against the 10 million included requests and bills its CPU time at the normal rate. **(table)** — `https://developers.cloudflare.com/workers/platform/pricing/`
- The D1 limits apply inside the handler as in any invocation (1000 queries, 30 seconds per query or batch). A large delete has to be chunked: "Data migrations like a large `UPDATE` or `DELETE` affecting millions of rows must be run in batches." — D1 limits page
- History: "**Cron Events** stores the 100 most recent invocations of your Cron Triggers." — cron-triggers page
- Local testing: "Local development does not run Cron Triggers automatically." A request to `/cdn-cgi/local/scheduled` on the dev server invokes the handler; this works under `wrangler dev` and the Cloudflare Vite plugin. — cron-triggers page
- Previews never run it: "Cron Triggers target production. Previews do not create separate scheduled invocations, and the scheduler does not call a Preview's `scheduled()` handler today." — `https://developers.cloudflare.com/workers/previews/resources/#cron-triggers`

## 3. Backups and leaving

### Time Travel

All from `https://developers.cloudflare.com/d1/reference/time-travel/` unless noted:

- "Time Travel is D1's approach to backups and point-in-time recovery. You can restore a database to any minute within the last 7 days on the Workers Free plan or 30 days on the Workers Paid plan."
- "You do not need to enable Time Travel. It is always on." "Database history and restoring a database incur no additional costs."
- Restore with Wrangler: `wrangler d1 time-travel restore YOUR_DATABASE --timestamp=UNIX_TIMESTAMP`, or `--bookmark=<bookmark>`; `wrangler d1 time-travel info YOUR_DATABASE --timestamp=...` returns the bookmark for a moment. Timestamps are Unix seconds or RFC 3339. — also `https://developers.cloudflare.com/workers/wrangler/commands/d1/`
- "Restoring a database to a specific point-in-time is a *destructive* operation, and overwrites the database in place." "Queries in flight will be cancelled, and an error returned to the client."
- A restore can be undone: "The restore operation will return a [bookmark] that allows you to [undo] and revert the database."
- No copies: "Time Travel does not yet allow you to clone or fork an existing database to a new copy."
- Rate: "10 restores per 10 minutes (per database)". **(table)** — limits page
- Longer retention is a do-it-yourself export: "You can automatically export your D1 database into R2 storage via REST API and Cloudflare Workflows. This may be useful if you wish to store a state of your D1 database for longer than 30 days." — guide at `https://developers.cloudflare.com/workflows/examples/backup-d1/`
- A deleted database can be brought back for a week: "The [D1 undelete API] now only accepts requests for databases that were deleted within the last 7 days." — `https://developers.cloudflare.com/changelog/post/2026-10-23-undelete-seven-day-window/`

### Export and import

All from `https://developers.cloudflare.com/d1/best-practices/import-export-data/` unless noted:

- Export is a SQL dump, not a SQLite file: "You can export a D1 database to a `.sql` file using [`wrangler d1 export`]". Full database: `npx wrangler d1 export <database_name> --remote --output=./database.sql`. Flags: `--table`, `--no-schema`, `--no-data`.
- The REST API does the same: `POST /export` "returns a polling bookmark and, once complete, a `signed_url` to download the `.sql` dump."
- "A running export will block other database requests."
- The binding's `dump()` method, which returned a SQLite file, is not available: "This API only works on databases created during D1's alpha period." — `https://developers.cloudflare.com/d1/worker-api/d1-database/#dump`
- Import takes SQL text only: "You cannot import a raw SQLite database (`.sqlite3` files) directly." A file is first converted with `sqlite3 db_dump.sqlite3 .dump > db.sql`, then `BEGIN TRANSACTION` and `COMMIT;` are removed from it. Import command: `npx wrangler d1 execute example-db --remote --file=users_export.sql`, up to 5 GiB.
- "You cannot import data from a MySQL or PostgreSQL database into D1, as the types and SQL syntax are not directly compatible."
- `--compatibility sqlite3_cli_only` gives a "Dump format" that "matches the output of the sqlite3 .dump command, including virtual tables, but cannot be imported into D1". Added 2026-11-12 for databases with FTS5 tables. — `https://developers.cloudflare.com/workers/wrangler/commands/d1/#d1-export`, `https://developers.cloudflare.com/changelog/post/2026-11-12-d1-export-virtual-tables/`
- The same page's "Known limitations" still says "Export is not supported for virtual tables"; the changelog entry above is newer.
- The newer `cf` command line has no export: "`cf d1` does not yet provide an `export` command."
- "Any numeric value in a column is affected by JavaScript's 52-bit precision for numbers."
- A dump loads into stock SQLite with the `sqlite3` tool, since it is SQL in SQLite's dialect. **(inference)** No Cloudflare page describes moving a D1 database to Postgres.

## 4. Where data lives

All from `https://developers.cloudflare.com/d1/configuration/data-location/` unless noted:

- Default: "D1 will automatically create your primary database instance in a location close to where you issued the request to create a database."
- **Location hints** **(table)**: `wnam`, `enam`, `weur` (Western Europe), `eeur` (Eastern Europe), `apac`, `oc`. Set at creation with `wrangler d1 create new-database --location=weur` or in the dashboard. A hint is not a guarantee: "Providing a location hint does not guarantee that D1 runs in your preferred location. Instead, it will run in the nearest possible location (by latency) to your preference."
- **Jurisdictions exist today.** "Jurisdictions are used to create D1 databases that only run and store data within a region to help comply with data locality regulations such as the [GDPR] or [FedRAMP]." Supported **(table)**: `eu` "The European Union", `fedramp`, `us`.
- Introduced on 2025-11-05 ("You can now set a [jurisdiction] when creating a D1 database to guarantee where your database runs and stores data."); `us` was added on 2026-10-02. — `https://developers.cloudflare.com/changelog/post/2025-11-05-d1-jurisdiction/`, `https://developers.cloudflare.com/changelog/post/2026-10-02-us-jurisdiction/`
- How it is set:
  - Wrangler: `npx wrangler@latest d1 create db-with-jurisdiction --jurisdiction=eu`
  - Dashboard: **Create Database** > **Data location** > **Specify jurisdiction**
  - REST API: `POST /accounts/<account_id>/d1/database` with `{"name": "...", "jurisdiction": "eu"}`
- **It cannot be changed afterwards.** "Jurisdictions can only be set on database creation and cannot be added or updated after the database exists. If a jurisdiction and a location hint are both provided, the jurisdiction takes precedence and the location hint is ignored."
- The REST reference agrees: the create call accepts `jurisdiction` ("eu or fedramp or us"), the update call accepts only `read_replication`, and the get call returns `jurisdiction`. — `https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/create/`, `.../methods/update/`, `.../methods/get/`
- Moving an existing database into the `eu` jurisdiction therefore means creating a new one and copying the data with export and import. **(inference)**
- The restriction covers the database, not the code that calls it: "Workers may still access the database constrained to a jurisdiction from anywhere in the world. The jurisdiction constraint only controls where the database itself runs and persists data. Consider using [Regional Services] to control the regions from which Cloudflare responds to requests."
- Read replicas respect it: "If a jurisdiction is configured, read replicas are only created within the jurisdiction set on database creation."
- A second Cloudflare page contradicts this. The Data Localization Suite compatibility table has a footnote on D1: "Jurisdictional Restrictions ([data location] / storage) options are not supported today." That page was last modified on 2026-12-18, the D1 data location page on 2026-12-08. — `https://developers.cloudflare.com/data-localization/compatibility/`
- Encryption: "All objects stored in D1, including metadata, live databases, and inactive databases are encrypted at rest." with AES-256; keys "are managed by Cloudflare". — `https://developers.cloudflare.com/d1/reference/data-security/`

## 5. Development

### Two command lines

- The D1 docs now show every command twice, for the new Cloudflare CLI (`cf`) and for Wrangler: "Use `cf` for new projects. In an existing project, use the CLI that the project already uses." This repo uses Wrangler. — for example `https://developers.cloudflare.com/d1/reference/migrations/`
- Differences that matter here: `cf d1` commands take the database UUID and "target your remote Cloudflare database by default"; Wrangler's `execute`, `export` and `migrations` commands take the binding or database name and default to local. — migrations page, `https://developers.cloudflare.com/cf/wrangler/migrate/`

### Migrations with Wrangler

- "Each migration is stored as an `.sql` file in your `migrations` folder." Applied ones are recorded in the `d1_migrations` table. — `https://developers.cloudflare.com/d1/reference/migrations/`
- `wrangler d1 migrations create <DATABASE> <MESSAGE>` writes a numbered file such as `0000_create_user_table.sql`. — `https://developers.cloudflare.com/workers/wrangler/commands/d1/`
- `wrangler d1 migrations list <DATABASE>` shows "unapplied migration files". — same page
- `wrangler d1 migrations apply <DATABASE>` flags: `--local` "(default)", `--remote`, `--preview` ("against a preview D1 DB"), `--persist-to`. — same page
- In CI: "When running the apply command in a CI/CD environment or another non-interactive command line, the confirmation step will be skipped, but the backup will still be captured." — same page
- On failure: "If applying a migration results in an error, this migration will be rolled back, and the previous successful migration will remain applied." — same page
- `<DATABASE>` is "The name or binding of the DB". Cloudflare's advice: "the binding name can change, whereas the database name cannot. Therefore, to avoid accidentally running migrations on the wrong binding, you may wish to use the database name for D1 migrations." — commands page, migrations page
- Binding keys in `wrangler.jsonc`: `binding`, `database_name`, `database_id`, and optionally `preview_database_id`, `migrations_dir`, `migrations_table`, `migrations_pattern`. `migrations_pattern` (since 2026-05-29) lets an ORM keep one folder per migration, as Drizzle does. — `https://developers.cloudflare.com/workers/wrangler/configuration/#d1-databases`, `https://developers.cloudflare.com/changelog/post/2026-06-04-migrations-pattern/`
- `preview_database_id` is about `wrangler dev`, not about Worker Previews: "If provided, `wrangler dev` uses this ID. Otherwise, it uses `database_id`. This option is recommended when using `wrangler dev --remote`". — Wrangler configuration page
- Foreign keys during a migration: "call `PRAGMA defer_foreign_keys = true` before making changes that would violate foreign keys." — migrations page

### How migrations reach production on deploy

- No page read describes an automatic migration step. The `wrangler deploy` and `wrangler preview` command reference mentions neither D1 nor migrations. — `https://developers.cloudflare.com/workers/wrangler/commands/workers/`
- "Workers Builds runs a two-step process": "**Build command** *(optional)*", then "**Deploy command** - Deploys your Worker to Cloudflare (defaults to `npx wrangler deploy`)". — `https://developers.cloudflare.com/workers/ci-cd/builds/configuration/`
- The one place Cloudflare documents migrations in a Git-triggered deploy puts them in the deploy script: "If you would like to run migrations as part of your setup, you can specify this in your `package.json` by running your migrations as part of your `deploy` script." Example: `"deploy": "npm run db:migrations:apply && wrangler deploy"` with `"db:migrations:apply": "wrangler d1 migrations apply DB_BINDING --remote"`. — `https://developers.cloudflare.com/workers/platform/deploy-buttons/#best-practices`
- Which of the two commands it goes in matters. A push to the production branch runs "the [build command], followed by the [deploy command]"; a push to any other branch runs "the [build command], followed by the [Preview command]". — `https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/`
- A migration placed in the build command would therefore also run on every preview build, against whichever database the command names; in the deploy command it runs on production builds only. **(inference)**
- The token Workers Builds creates by default is documented with these permissions: "**Account:** Account Settings (read), Workers Scripts (edit), Workers KV Storage (edit), Workers R2 Storage (edit)", "**Zone:** Workers Routes (edit)", "**User:** User Details (read), Memberships (read)". D1 is not in the list. A custom token can be selected instead. — Builds configuration page
- "`D1:Edit` permission is required for any database writes via HTTP API." and "Wrangler commands use REST APIs to perform their operations." — `https://developers.cloudflare.com/d1/platform/release-notes/` (2025-05-02), `https://developers.cloudflare.com/d1/best-practices/query-d1/`
- Workers Builds provides `WORKERS_CI_BRANCH` and `WORKERS_CI=1` to the commands. — Builds configuration page
- Creating the database can be automatic, the schema cannot: with a binding that has no `database_id`, "When you run `wrangler deploy`, resources will be created for you, and their IDs will be written back to your configuration file." From a Git-triggered deploy, "these resource IDs will not be written back to your repository." The page does not say how a jurisdiction would be given to a database created this way. — `https://developers.cloudflare.com/workers/wrangler/configuration/#automatic-provisioning`
- The auth library has its own tables. Better Auth takes the D1 binding directly (`database: env.DB`), and its docs say "Cloudflare D1 can only be queried through a Cloudflare Worker, so the CLI cannot access it directly." **(earlier research)** — `https://www.better-auth.com/docs/concepts/database`

### Local D1

- "D1 supports local development, running an emulated local D1 database powered by the same SQLite engine that D1 runs in production". — `https://developers.cloudflare.com/d1/best-practices/local-development/`
- `wrangler dev` uses it by default: "A local session does not have access to your production data by default. To access your production (remote) database, set `"remote": true` in the D1 binding configuration." "Any changes you make when running against a remote database cannot be undone." — same page
- The Cloudflare Vite plugin behaves the same: "When you run either `wrangler dev` or [`vite`], [Miniflare] automatically creates **local versions** of your resources (like [KV], [D1], or [R2])." — `https://developers.cloudflare.com/workers/local-development/local-data/`
- Local databases start empty and are filled through Wrangler in both cases: "you can only [populate local resources with data] via the Wrangler CLI." That is `npx wrangler d1 migrations apply <DATABASE> --local` and `npx wrangler d1 execute <DATABASE_NAME> --file=./schema.sql --local`. — same page, Wrangler D1 commands page
- Data persists between runs. Wrangler: "By default, data is persisted across each run of `wrangler dev`." Vite plugin: "By default, state is persisted to `.wrangler/state`." (`persistState` option). — D1 local-development page, `https://developers.cloudflare.com/workers/vite-plugin/reference/api/`
- In local development `meta.served_by_region` and `meta.served_by_primary` "are `undefined`". — read-replication page
- Plugin versions **(source code)**, npm registry: `@cloudflare/vite-plugin` 1.72.3 (tag `latest-1`) has peers `vite ^6.1.0 || ^7.0.0 || ^8.0.0` and `wrangler ^4.175.0`; 2.2.3 (tag `latest`) has peer `vite ^7.0.0 || ^8.0.0` and no Wrangler peer. The v2 line builds for `cf build` and `cf deploy`; the plugin docs link "Migrate from v1 to v2". — `https://developers.cloudflare.com/workers/vite-plugin/`. The two tracks are described in the earlier server-functions research.

### Tests in Vitest

- **The package was renamed.** "`@cloudflare/vitest-plugin` replaces `@cloudflare/vitest-pool-workers`. Configuration helpers move from the `/config` subpath to the package root; other APIs and Vitest options are unchanged." A codemod exists: `npx @cloudflare/codemods vitest:pool-workers-to-vitest-plugin`. — `https://developers.cloudflare.com/workers/testing/vitest-integration/migration-guides/migrate-to-vitest-plugin/`
- **`@cloudflare/vitest-pool-workers` does not accept Vitest 5.** Its last version, 0.23.0 (registry entry last modified 2026-10-07), has peer `vitest ^4.1.0` and the deprecation notice "@cloudflare/vitest-pool-workers has been renamed to @cloudflare/vitest-plugin. This package will not receive future updates." **(source code)** — npm registry
- **`@cloudflare/vitest-plugin` supports Vitest 4.1+ and 5.** "The `@cloudflare/vitest-plugin` package supports Vitest 4.1+ and Vitest 5 ( `^4.1.0 || ^5.0.0`). Vitest 5 requires `@cloudflare/vitest-plugin` `1.4.0` or later." — `https://developers.cloudflare.com/workers/testing/vitest-integration/write-your-first-test/`. The registry agrees: 1.13.2 (published 2026-12-21) has peer `vitest ^4.1.0 || ^5.0.0`; 1.3.0 had `vitest ^4.1.0`. **(source code)**
- Vite 8 is not named by the plugin; it has no `vite` peer. Vitest 5.1.2 itself has peer `vite ^6.4.0 || ^7.0.0 || ^8.0.0`. **(source code)** — npm registry
- Setup is a Vite plugin in the Vitest config: `cloudflareTest({ wrangler: { configPath: "./wrangler.jsonc" } })`, imported from `@cloudflare/vitest-plugin`, "which runs your Vitest tests inside the Workers runtime." — write-your-first-test page, `https://developers.cloudflare.com/workers/testing/vitest-integration/`
- D1 is simulated offline: "**KV**, **D1**, **R2**, **Durable Objects**, **Queues**, **Workflows** | Simulated locally". **(table)** — vitest-integration page
- **Isolation is per test file, not per test.** "By default, the Workers Vitest integration isolates local storage **per test file**, not per individual test." "Storage is **not** automatically reset between individual `test()` or `it()` blocks within the same test file." — `https://developers.cloudflare.com/workers/testing/vitest-integration/isolation-and-concurrency/`
- The per-test rollback is gone: "In the Vitest 3 integration (`@cloudflare/vitest-pool-workers` v0.12.x), `isolatedStorage` rolled back storage after each test. The Vitest 4 integration (`@cloudflare/vitest-pool-workers` v0.13.0 and later, and `@cloudflare/vitest-plugin`) ignores the removed `isolatedStorage` and `singleWorker` options at runtime." — same page
- Documented ways to keep tests in one file apart: delete the test's own rows in `afterEach()`; use unique IDs; call `reset()` from `cloudflare:test`; or split into files. `reset()` "clears stored data, including D1 tables and migration history", so "reapply migrations in `beforeEach()`". — same page
- Applying migrations in tests:
  - In the Vitest config (Node.js): `readD1Migrations(migrationsPath)` "Reads all [D1 migrations] stored at `migrationsPath` and returns them ordered by migration number." The result is passed in as a test-only binding, for example `bindings: { TEST_MIGRATIONS: migrations }`. — `https://developers.cloudflare.com/workers/testing/vitest-integration/configuration/`
  - In a setup file or test: `applyD1Migrations(db, migrations, migrationTableName?)` from `cloudflare:test` "Applies all un-applied [D1 migrations] stored in the `migrations` array to database `db`". — `https://developers.cloudflare.com/workers/testing/vitest-integration/test-apis/#d1`
  - Example project: `https://github.com/cloudflare/workers-sdk/tree/main/fixtures/vitest-plugin-examples/d1`
- Limits that touch this repo:
  - "Custom Vitest `environment`s or `runner`s are not supported when using the Workers Vitest integration." The repo's tests run in `jsdom`. — configuration page
  - "Native code coverage via [V8] is not supported. You must use instrumented code coverage via [Istanbul] instead." — `https://developers.cloudflare.com/workers/testing/vitest-integration/known-issues/`
  - "Fake timers change JavaScript time, including `Date.now()`, but do not change SQLite functions such as `CURRENT_TIMESTAMP`." — same page
  - With a remote D1 binding in the config, "SQL writes and deletes affect the remote database"; `remoteBindings: false` in `cloudflareTest()` turns that off. — isolation page

## 6. Preview builds for pull requests

### What a preview build runs

- "For preview builds, a **Preview command** runs instead (defaults to `npx wrangler preview`), which creates or updates a [Preview] without promoting it to production." — `https://developers.cloudflare.com/workers/ci-cd/builds/configuration/`
- "Worker Previews requires `Wrangler 4.135.0` or later." Announced on 2026-09-22. — `https://developers.cloudflare.com/workers/previews/`, `https://developers.cloudflare.com/changelog/post/2026-09-22-worker-previews/`
- There is an older model. "Workers that were connected to Builds before [Worker Previews] keep the previous preview model until you complete a one-time switch." "After switching, you cannot return to the previous preview model, which uses production settings." — `https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/`
- In that older model, and whenever the Preview command is `npx wrangler versions upload`, the result is a Version URL: "A Version URL runs one uploaded Worker version with the production resources configured for that version. It does not create isolated branch resources." "Do not use Version URLs for branch or pull request testing." — `https://developers.cloudflare.com/workers/previews/compare-workflows/`

### Which D1 database a Preview binds to

- **Under Worker Previews the top-level (production) D1 binding is not inherited. A Preview gets a D1 binding from `previews.d1_databases` in the Wrangler file, or from the Previews Base configuration in the dashboard (next bullets).** "Previews do not inherit production settings. Define them in the `previews` block of your Wrangler configuration file." — previews page
- The `previews` block "is required, but it can be empty if your Preview does not need separate settings." — `https://developers.cloudflare.com/workers/previews/configuration/`
- What an empty block still gets from the top level, **(table)** on the configuration page:
  - "Top level only": `assets`, `compatibility_date`, `compatibility_flags`.
  - "Top level or `previews` block": `placement`, `observability`, `logpush`, `limits`.
  - "Needs a `previews` block": `vars`, "Storage and data bindings" ("Examples: KV, D1, R2, Hyperdrive, Vectorize, Analytics Engine, Pipelines, and Secrets Store"), service bindings, queue producers, `define`, `tail_consumers`.
- So the comment in this repo's `wrangler.jsonc` ("Empty: previews use the settings above.") holds for the keys the file has today (`assets`, `compatibility_date`). It will not hold for a top-level `d1_databases` entry or `vars`. **(inference)**
- A binding that the Preview configuration lacks is missing in the Preview: "If `npx wrangler preview` creates a Preview URL but warns that bindings are missing, the URL is live but the runtime configuration is incomplete. Copy the missing bindings into the `previews` block, using Preview-safe values and test resources." For a missing Durable Object binding the page names the result: "the binding will not exist in the Preview and your Worker can return a **1101 error**." — configuration page, `https://developers.cloudflare.com/workers/previews/resources/`
- The database is chosen by ID, with no copy made per Preview: "`d1_databases` | Binds to a D1 database by `database_id`. Two Previews sharing the same `database_id` share rows. | Bind to a different D1 database." **(table)** — resources page
- Putting the production `database_id` there makes every Preview read and write production rows. **(inference)** from the row above; the docs say the same of service bindings: "requests from your Preview read and write production data".
- D1 gets no automatic per-Preview copy. "Cloudflare automatically provisions a new [Durable Object namespace] and [container instances] for each Preview. KV, D1, R2, and other resources are isolated when you bind the Preview to a separate resource." — previews page
- The dashboard holds a second source, the Previews Base configuration, and Wrangler uses it unless told not to:
  - The Worker's **Settings** have "toggles for **Production** and **Previews Base**" for "**Variables and secrets**, **Bindings**, **Observability**, and **Runtime**". "Select **Previews Base** in each section to configure what new Previews start from. You can import names and values from production, then edit them." — configuration page
  - `wrangler preview --ignore-base-config` (default: false): "Only use settings from your Wrangler file, ignoring the Preview base config configured in the Cloudflare dashboard." — `https://developers.cloudflare.com/workers/wrangler/commands/workers/#preview`
  - So by default a D1 binding entered in Previews Base, including one imported from production with the production `database_id`, reaches new Previews even when the `previews` block has none. **(inference)** from the flag's description; how the two sources are merged is not described (see the *Not verified* section).
  - Cloudflare's instruction is to keep the file complete: "You can configure Previews Base settings in the dashboard, but you must copy the generated configuration into your Wrangler file." "When you run `npx wrangler preview`, Wrangler uses the configuration file from your current branch as the source of truth." — configuration page

### The documented way to keep Previews away from production data

From `https://developers.cloudflare.com/workers/previews/resources/#d1-migrations`:

1. One shared staging database for all Previews, declared on the base branch: "Use your base branch to configure one staging database that all Previews share by default."

   ```jsonc
   {
     "previews": {
       "d1_databases": [
         { "binding": "DB", "database_name": "preview-shared-db", "database_id": "<PREVIEW_DATABASE_ID>" }
       ]
     }
   }
   ```

2. A second config file for migrations, `wrangler.preview-migrations.jsonc`, that declares the same database under top-level `d1_databases` with `"migrations_dir": "migrations"`. "The two files must point to the same physical database."
3. Apply before deploying: `npx wrangler d1 migrations apply PREVIEW_DB --remote --config wrangler.preview-migrations.jsonc`, then `npx wrangler preview`. "Apply migrations to the database used by the branch before deploying its Preview."
4. Optional isolation per branch: "A branch that needs an isolated database overrides that binding in its own configuration." The page describes no step that creates or deletes that database together with the Preview. **(inference)**

Other facts on the same pages:

- Sharing has a cost: "Previews bound to the same D1 `database_id` share data and schema changes." "If multiple Previews share the same `database_id`, run the migration command for that database only once." — `https://developers.cloudflare.com/workers/previews/get-started/`, resources page
- Who runs step 3 in Workers Builds is not described; the page shows the commands only. A Preview command can be customised, but "Custom commands must invoke `npx wrangler preview` or `npx cf previews deploy`". — build-branches page
- Secrets for Previews are set separately: `npx wrangler preview base-config secret put SECRET_NAME` for all new Previews, `npx wrangler preview secret put SECRET_NAME --name <preview>` for one. — configuration page
- "Preview URLs are public by default. Use [Cloudflare Access] to require sign-in." — previews page
- Limits **(table)**: 100 Previews per Worker on Free, 500 on paid plans; 100 deployments per Preview. "When a limit is reached, Cloudflare automatically deletes the oldest". — previews page
- With `cloudflare.config.ts` (the `cf` track) the same choice is code: `id: isPreview ? "<PREVIEW_DATABASE_ID>" : "<PRODUCTION_DATABASE_ID>"`. — resources page

## 7. Against Postgres at Neon through Hyperdrive

Facts side by side. Neon and Hyperdrive lines are **(earlier research)** unless a URL fetched today is given.

| | D1 | Neon through Hyperdrive |
| --- | --- | --- |
| Waking from idle | Not billed when idle; no wake-up time is published (see the *Not verified* section) | Compute "automatically scales to zero after 5 minutes" (fixed on Free) and "reactivates automatically within a few hundred milliseconds" |
| Cost at zero traffic | $0 on top of the $5 Workers Paid plan: no compute charge, first 5 GB included | Neon Free: $0 with 100 CU-hours per project per month and 1 GB. Neon Launch: "no monthly minimum", $0.106 per CU-hour, $0.35 per GB-month. Hyperdrive is "included in both the Free and Paid [Workers plans]" |
| Size ceiling | 10 GB per database, "cannot be further increased" | 1 GB per project on Neon Free; Cloudflare names Hyperdrive for "large (1TB, 100TB or more) single databases" (`https://developers.cloudflare.com/workers/platform/storage-options/`) |
| SQL dialect | SQLite | Postgres |
| Transactions | `batch()` only; no `BEGIN`/`COMMIT`; conditional `UPDATE ... RETURNING` | Interactive `BEGIN`/`COMMIT` transactions work: "The Hyperdrive connection pooler operates in transaction mode, where the client that executes the query communicates through a single connection for the duration of a transaction." Session-level advisory locks are not supported (`https://developers.cloudflare.com/hyperdrive/concepts/connection-pooling/`) |
| Reads after writes | All queries go to the primary unless read replication is switched on and the Sessions API is used | Hyperdrive caches read queries by default for 60 seconds ("`max_age` = 60 seconds (1 minute)"); it "does not cache writes." |
| Connection from the Worker | A binding (`env.DB`); no connection string or pool | "Create a new client instance for each request. Hyperdrive maintains the underlying database connection pool" |
| Local development | Simulated by Miniflare with no setup | Connects straight to a Postgres you run or reach: "Hyperdrive's connection pooling and query caching do not take effect." |
| Tests | "Simulated locally" in the Vitest plugin | "Direct connection to a local database" (`https://developers.cloudflare.com/workers/testing/vitest-integration/`) |
| Previews | A separate D1 database bound in `previews.d1_databases`; no automatic per-Preview database is described | A separate Hyperdrive configuration: "Must be created manually. True data isolation requires a separate config pointing at a separate database or schema." (`https://developers.cloudflare.com/workers/previews/resources/`) |
| Backups | Time Travel, 30 days on Workers Paid, no extra cost, restore in place only | Neon Free: 6-hour history up to 1 GB of changes. Launch: up to 7 days at $0.20 per GB-month |
| Region | `eu` jurisdiction or a `weur`/`eeur` hint; fixed at creation | Named regions, among them AWS eu-central-1 (Frankfurt); "You cannot change the region" of a project |
| Exit | SQL dump in SQLite's dialect; no documented path to Postgres | "`pg_dump` works on any plan" |
| Sync to a store in the browser | First-party: "none found on the pages read". The third-party engines surveyed need Postgres | PowerSync, Electric and Zero replicate from Postgres through logical replication, which keeps a Neon compute awake |
| Auth library | Better Auth takes the D1 binding directly | Better Auth's Cloudflare guide: "Workers don't allow I/O across requests," so a module-scope auth instance cannot hold a `pg` pool, even through Hyperdrive |

## Not verified

Nothing was run against D1 or its local simulator; every line above is from documentation, type definitions or registry metadata. Neon, Hyperdrive and Better Auth lines marked **(earlier research)** were not fetched again.

1. **Consistency of plain `env.DB` calls.** No page names the isolation or consistency level without the Sessions API. That a read after a write sees the write is inferred from "routes all queries" to the primary and "processes queries one at a time".
2. **Making a batch depend on an earlier statement.** A zero-row `UPDATE` does not roll a batch back. Whether a later statement can be gated with the SQL function `changes()` (on the runtime's allowlist), or the batch aborted with `RAISE(ABORT, ...)` in a trigger, is not documented; only constraint failures are shown.
3. **Details of the result object.** Whether `run()` on `UPDATE ... RETURNING` fills `results` (the docs use `first()`), and whether `meta.changes` counts rows changed by triggers.
4. **First query after idle.** No page gives a wake-up or cold-start time for a D1 database.
5. **Read replication.** Still marked Beta; no general-availability date found.
6. **Jurisdiction, conflicting pages.** The D1 data location page, changelog and REST reference describe jurisdictions as available; the Data Localization Suite compatibility page (modified 2026-12-18) says they "are not supported today".
7. **Jurisdiction, scope.** Where inside the EU the database is placed; whether Time Travel history, durability copies and the export file behind the `signed_url` stay inside; whether any plan is required; how a jurisdiction is given to an automatically provisioned database.
8. **Migrations on deploy.** No automatic step was found in `wrangler deploy`, `wrangler preview` or Workers Builds; this is absence in the pages read, not a statement by Cloudflare. Whether the default Workers Builds token (no D1 permission in its documented list) can run `wrangler d1 migrations apply --remote` is not stated.
9. **Previews, sources of bindings.** How the dashboard's Previews Base and the file's `previews` block are merged; what `env.DB` is in a Preview that has the binding in neither; whether automatic provisioning works inside `previews` and could give each Preview its own database; where the Preview migration step is meant to run in Workers Builds.
10. **This Worker's preview model.** Whether it is on Worker Previews or still on the older model "which uses production settings" is a dashboard state; the repo's `"previews": {}` suggests the switch was made.
11. **Vitest setup.** Whether `@cloudflare/vitest-plugin` works with Vite 8 (the docs name Vitest versions only; no `vite` peer dependency), and how Worker tests share a setup with the repo's `jsdom` tests (custom environments are unsupported; no mixed configuration is shown).
12. **Vite plugin track.** Whether `@cloudflare/vite-plugin` 2.x, which has no Wrangler peer dependency, deploys with `wrangler deploy` and Workers Builds; the earlier server-functions research lists the same open point.
13. **Virtual-table export.** The import-export page says it is unsupported; the newer changelog entry says `--compatibility sqlite3_cli_only` exports them.
14. **Latency.** No source measures D1 against Neon through Hyperdrive from Europe.
