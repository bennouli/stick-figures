# Browser storage in an installed PWA

Research note. Facts only, no recommendation. All sources were fetched on **2026-12-22**; that is the "date checked" for every URL below unless a different date is given. A page's own publication or last-modified date is given where the page states one.

Browser versions current on the day of checking: Safari 27.3 (released 2026-12-14, iOS/iPadOS 27.3) [S-PT]; Chrome stable for Android 160 [CRV]; Firefox 162 [FXV]. MDN notes that in the EU, from iOS 17.4, browsers with alternative engines follow their own storage policies and not WebKit's [MDN-Q]; whether that extends to iPadOS was not checked.

How to read this note:

- A claim followed by a tag such as [WK-23] is taken from that source (list at the end).
- "Measured here" means a figure produced for this note by downloading the published package and compressing its files; it is not a figure the source states.
- "Not verified" means no primary source was found; nothing in this note is filled in from memory.
- Quotation marks: the WebKit, sqlite.org, wa-sqlite and SQLite README quotes were checked against the raw page text. Quotes from MDN, web.dev, Chrome for Developers and blink-dev came through a page-summarising fetch tool and may not be letter-exact.

## 1. Summary table

| | localStorage | IndexedDB | OPFS | SQLite (WASM) on OPFS |
|---|---|---|---|---|
| Capacity | About 5 MiB per origin [MDN-Q] | Origin quota (see §2) | Origin quota (see §2) [MDN-OPFS] | Origin quota; errors beyond it surface as generic I/O errors [SQ-P] |
| Value types | Strings only [WEBDEV] | Structured-clone objects, "including files/blobs" [MDN-IDB] | Files (bytes) | SQL rows; BLOB columns |
| Worker access | No: "not accessible from web workers or service workers" [WEBDEV] | Yes [MDN-IDB] | Yes; the synchronous handle exists only in dedicated workers [MDN-SAH] | Official build: OPFS back ends are worker-only [SQ-P]. wa-sqlite: all OPFS VFSs but one are worker-only [WA-VFS] |
| Main-thread access | Yes, synchronous and blocking [MDN-WS] | Yes, asynchronous [MDN-IDB] | Yes, asynchronous API (`getFile()`, `createWritable()`) [MDN-OPFS] | Official build: only without OPFS (in-memory, or kvvfs in localStorage) [SQ-P] [SQ-NPM]. wa-sqlite: OPFSAnyContextVFS, with very slow writes [WA-VFS] |
| Several tabs | Shared; other tabs get a `storage` event [MDN-WS] | Shared; transactions; a schema upgrade waits until other tabs close their connection [MDN-UIDB] | Shared; a sync access handle takes an exclusive lock on its file [MDN-SAH] | Depends on the VFS (see §5) |
| Library download | None (built in) | None (built in); optional wrapper `idb` 8.0.4 is about 3 kB gzip (measured here, §5.4) | None (built in) | About 0.39–0.82 MB gzip depending on package and build (measured here, §5.4) |
| Covered by Safari's 7-day rule in a browser tab | Yes [WK-TP] | Yes [WK-TP] | Not named in WebKit's list; see §3.2 | Same as OPFS |

## 2. How much each can hold

### localStorage

- "Browsers can store up to 5 MiB of local storage, and 5 MiB of session storage per origin"; exceeding it throws `QuotaExceededError` [MDN-Q, last modified 2026-01-05].
- web.dev states "about 5MB", strings only [WEBDEV].
- The SQLite project notes that because JavaScript strings use two-byte characters the usable space is smaller than the nominal limit [SQ-P].

### IndexedDB, OPFS, Cache API (shared origin quota)

These share one quota per origin. `navigator.storage.estimate()` reports usage and quota; the quota is an upper limit, not a guarantee, so `QuotaExceededError` handling is still needed [WK-23].

**Safari / WebKit (iPadOS, iOS, macOS), Safari 17.0 and later** [WK-23, published 2023-08-10]:

- "For a browser app, the origin quota is up to 60% of the total disk space. For other apps, the origin quota is up to 15% of the total disk space."
- "For a browser app, overall quota is up to 80% of the total disk space. For other apps, overall quota is up to 20% of the total disk space."
- "When a web app is running standalone (as Home Screen Web App on iOS or Web App added to dock on macOS), it has the same origin quota and overall quota as when it is opened in a browser app."
- "Safari 17.0 no longer prompts users about a website wanting to use more space."
- Quota "might change based on factors like existing usage and site visit frequency" (to reduce fingerprinting).
- The policy covers localStorage, Cache API, IndexedDB, Service Worker and File System storage.
- MDN repeats these figures and adds that Safari before 17 gave an initial 1 GiB and then asked the user [MDN-Q].

**Chrome and Chromium browsers (Android tablets, desktop, Edge)** [MDN-Q] [WEBDEV]:

- "an origin can store up to 60% of the total disk size in both persistent and best-effort modes"; the browser as a whole uses at most 80% of disk.
- Incognito reduces this to about 5%; with "Clear cookies and site data when you close all windows" the quota is about 300 MB [WEBDEV].

**Firefox** [MDN-Q]:

- Best-effort: the smaller of 10% of the disk holding the profile, or 10 GiB (a group limit shared by all origins of the same site).
- Persistent: up to 50% of the disk, capped at 8 TiB.

**Conflicts between sources:**

- web.dev says Safari "appears to allow about 1GB" with 200 MB prompt increments, and gives Firefox 2 GB per group [WEBDEV, undated; mentions a 2024 content update]. The WebKit post (the owner of the Safari fact) and MDN (updated 2026-01-05) contradict it with the figures above. MDN attributes a 1 GiB initial quota with a user prompt to Safari versions before 17 [MDN-Q].

## 3. When the browser deletes data

### 3.1 Storage pressure and quota eviction (all browsers)

- By default every origin is "best-effort". Under storage pressure, or when the browser's overall limit is exceeded, browsers delete whole origins in least-recently-used order; persistent origins are skipped [MDN-Q].
- Eviction is all-or-nothing per origin: "all of its data, not parts of it, is deleted at the same time" [MDN-Q]. localStorage, IndexedDB and OPFS of one origin therefore go together.
- WebKit: eviction happens "when exceeding the overall quota, when the system is under storage pressure, or" under tracking prevention. Order is least-recently-used, where "the last use time is the time of the last user interaction, or the time of the last storage operation". An origin "might be excluded from eviction if it has active page at the time of eviction, or its storage is in persistent mode" [WK-23].

### 3.2 Safari's seven-day rule

- Rule: "ITP deletes all cookies created in JavaScript and all other script-writeable storage after 7 days of no user interaction with the website." Listed forms: IndexedDB, LocalStorage, Media keys, SessionStorage, Service Worker registrations and cache [WK-TP, undated current documentation page].
- The 2020 announcement words the trigger as "after seven days of Safari use without user interaction on the site" [WK-20, published 2020-03-24]. Interaction means click, tap or keyboard entry [WK-TP].
- MDN: applies "when cross-site tracking prevention is turned on"; server-set cookies are exempt [MDN-Q].
- **Installed Home Screen apps are exempt.** "The first-party domain of home screen web applications is exempt from ITP's 7-day cap on all script-writeable storage, i.e. ITP always skips that domain in its website data removal algorithm. In addition, the website data of home screen web applications is kept isolated from Safari" [WK-TP].
- The 2020 post describes the same carve-out differently: "Web applications added to the home screen are not part of Safari and thus have their own counter of days of use. Their days of use will match actual use of the web application which resets the timer. We do not expect the first-party in such a web application to have its website data deleted." [WK-20]
- OPFS is not in either list (both predate or do not mention it). WebKit's 2022 OPFS post says only that its storage lifetime matches IndexedDB and localStorage and follows the Storage Standard [WK-OPFS, published 2022-02-14]. WebKit's 2023 post lists inactivity under tracking prevention as an eviction trigger for the storage types it covers, which include File System [WK-23]. No source states explicitly that the seven-day rule deletes OPFS data.
- The exemption covers the installed app only. The same site opened in a Safari tab is subject to the rule.

### 3.3 Installed app storage is separate from Safari's

- Home Screen web app data "is kept isolated from Safari" [WK-TP]. A WebKit engineer on the related bug: "The current behavior (on Apple platforms) is by design. Home Screen apps are created as isolated entities without shared state with the browser." [WK-BUG, comment of 2022-02-01; bug still open, last changed 2022-06-14]
- Consequence stated in that bug report: data created in a Safari tab is not present in the Home Screen app after installing.
- Since iOS/iPadOS 26: "By default, every website added to the Home Screen opens as a web app" [WK-26, published 2025-09-15].
- On iOS/iPadOS 16.4+ a site added to the Home Screen from a third-party browser also opens as a web app [WK-PUSH, published 2023-02-16].

### 3.4 `navigator.storage.persist()`

- Supported: Chrome 55, Firefox 57, Safari 15.2 [BCD]. WebKit calls the Storage API "fully supported" from Safari 17.0 [WK-23]; `estimate()` is Safari 17+ [BCD].
- Effect: a persistent origin is not evicted automatically; only the user can clear it [MDN-Q].
- Safari: no prompt. "WebKit currently grants a request based on heuristics like whether the website is opened as a Home Screen Web App." [WK-23] No other heuristic is documented.
- Chrome: no prompt. Heuristics are site engagement, installed or bookmarked, notification permission; otherwise silently denied, and the request can be repeated later [WD-PERSIST].
- Firefox: shows a permission prompt to the user [MDN-Q] [WD-PERSIST].

### 3.5 Other deletion paths

- The user clearing site data deletes everything, including OPFS [MDN-OPFS].
- Private browsing: data is deleted when the session ends [MDN-WS]; OPFS was unavailable in Safari Private Browsing windows as of the 2022 post [WK-OPFS].
- sqlite-wasm's `opfs-sahpool` VFS wipes its own storage if initialisation fails, unless `preserveOnInitFailure` (added in 3.54) is set [SQ-P].
- Not verified: what happens to data when a Home Screen app is removed on iPadOS, and when an installed PWA is uninstalled on Android or desktop.

## 4. Per-technology details

### 4.1 localStorage

- Synchronous; blocks the main thread [MDN-WS, last modified 2025-02-22].
- Not available in workers or service workers [WEBDEV].
- Other tabs of the same origin receive a `storage` event on change [MDN-WS].
- Safari 26 blocks known fingerprinting scripts from "setting long-lived script-written storage such as cookies or LocalStorage" [WK-26].

### 4.2 IndexedDB

- Asynchronous, transactional, same-origin, available in workers, stores Blobs and Files [MDN-IDB, last modified 2025-04-03].
- Several tabs: all tabs share the database. Opening with a higher version requires every other open connection to close first (`versionchange` / `blocked`) [MDN-UIDB, last modified 2026-09-11].
- On browser shutdown or loss of the disk, open transactions abort with `AbortError` [MDN-UIDB].
- Safari 27.0 release notes list three IndexedDB fixes, including "IndexedDB connections in workers to recover after a network process crash" and transactions being "blocked for an extended period before starting when another page's transaction was suspended in the background" [S27].
- Point releases 26.1–26.6 and 27.1–27.3 were scanned for storage items [S-PT]. They contain IndexedDB bug fixes only: mismatched metadata version (26.4); "IndexedDB connections could become permanently broken until the page was reloaded" (26.5); a `put()` that fails a unique index constraint "deleting the record it would have overwritten" (27.3). None mentions quota, eviction, `persist()` or the seven-day rule.

### 4.3 Origin private file system (OPFS)

- Private to the origin, not visible to the user, counted against the origin quota, deleted when site data is cleared [MDN-OPFS, last modified 2025-07-14].
- Support for `navigator.storage.getDirectory()`: Chrome 86 (Android 109), Firefox 111, Safari 15.2 [BCD].
- `createSyncAccessHandle()` (synchronous, in-place read/write, dedicated workers only): Chrome 102 (Android 109), Firefox 111, Safari 15.2 [BCD]; MDN marks it Baseline since March 2023 [MDN-SAH, last modified 2025-07-04].
- `createWritable()` (asynchronous stream, usable on the main thread and in workers): Chrome 86 (Android 109), Firefox 111, **Safari 26** [BCD]; "Added support for the File System WritableStream API" [S26, released 2025-09-15]. Before Safari 26 the sync handle's `write()` was "the only way to write a file in WebKit" [WK-OPFS].
- Locking: a sync access handle "takes an exclusive lock on the file"; a second open throws `NoModificationAllowedError` [MDN-SAH]. The `mode` option (`read-only`, `readwrite-unsafe`), which allows several handles on one file, is Chrome 121+ only; not in Safari or Firefox [BCD].
- Reading back: `getFile()` returns a `File` (a Blob) without a worker; Safari 15.4+ [WK-OPFS].
- Safari 27.0 fixed `FileSystemDirectoryHandle.removeEntry()` "to correctly remove entries" and `resolve()` [S27]. Safari 27.3 "Added support for serializing and storing `FileSystemHandle` objects" [S-PT].

## 5. SQLite compiled to WebAssembly

### 5.1 Official build: `@sqlite.org/sqlite-wasm`

- npm latest is `3.55.0-build1`, published 2026-12-09 [NPM]. The sqlite.org trunk documentation already describes 3.56 [SQ-P]; trunk statements may be ahead of the npm release.
- The npm package "wraps the code of SQLite Wasm with no changes, apart from added TypeScript types" [SQ-NPM].
- "Only the worker versions allow you to use the origin private file system (OPFS) storage back-end." [SQ-NPM]
- "The Worker1 and Promiser1 APIs are, as of 2026-04-15, deprecated. They will not be removed, but they also will not be extended further." [SQ-NPM]
- Storage back ends [SQ-P]:

| VFS | Needs | Several tabs / connections | Notes |
|---|---|---|---|
| `kvvfs` | Main thread; localStorage or sessionStorage | One database per storage object | "Storage limits are small: typically 5MB" |
| `opfs` | Worker; `SharedArrayBuffer`, so COOP and COEP headers; Safari 17+ | Yes, with contention: locks are taken per operation and failures surface as `SQLITE_BUSY` | "Safari versions less than version 17 are incompatible with the current OPFS VFS implementation" |
| `opfs-wl` (added 3.53.0) | As `opfs`, plus `Atomics.waitAsync()` and Web Locks | Yes; lock requests served first-in first-out | Performance "on par" with `opfs` |
| `opfs-sahpool` (added 3.43) | Worker; sync access handles only | No: one connection holder at a time. Since 3.50 `pauseVfs()` / `unpauseVfs()` let another tab take over | "Should work on all major browsers released since March 2023. Does not require COOP/COEP HTTP headers". "Easily the highest OPFS performance of the options described". File names are mapped internally, so files are not readable as plain OPFS files |
| OPFS over WASMFS | Custom build | None | Deprecated as of 3.56.0, removal planned for 3.57.0 |

- Required headers for `opfs` and `opfs-wl`: `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` [SQ-P] [SQ-NPM]. `COEP: credentialless` is an alternative in Chrome 96+ and Firefox 119+, but is not supported in Safari [BCD].
- `SharedArrayBuffer`: Chrome 68 (Android 89), Firefox 79, Safari 15.2 [BCD]. "To use shared memory your document must be in a secure context and cross-origin isolated" [MDN-SAB]. `Atomics.waitAsync`: Chrome 90, Safari 16.4, Firefox 145 [BCD]. Web Locks: Chrome 69, Firefox 96, Safari 15.4 [BCD].
- The SQLite docs say the COOP/COEP headers come with "associated restrictions" [SQ-P]; what those restrictions are for cross-origin resources was not looked up for this note.
- WAL mode on OPFS (since 3.47) requires `locking_mode=exclusive`, which removes concurrency for `opfs` / `opfs-wl` [SQ-P].
- `opfs-sahpool` versions before 3.54 had a locking bug that could corrupt data with several connections in one thread [SQ-P].
- Known limits of the `opfs` VFS: the reliable number of concurrent connections is unknown; testing in 2026-03 handled 8–10 workers provided clients handle `SQLITE_BUSY` [SQ-P].
- Repo fact: this repo's `vercel.json` sets no response headers today, so the app is not cross-origin isolated.

### 5.2 wa-sqlite

- "A WebAssembly build of SQLite with support for writing SQLite virtual filesystems completely in Javascript" [WA].
- Versions: GitHub master is 1.2.0, built against SQLite 3.53.0, last commit 2026-11-18 [WA-SRC]. The npm package `wa-sqlite` is still 1.0.0 from 2024-01-05 [NPM], so npm does not carry the current upstream version.
- Builds: synchronous, Asyncify and JSPI [WA]. JSPI is available in Chrome 137, Firefox 153 and Safari 27 [BCD] [S27].
- Example VFS classes [WA-VFS] (the table there marks every VFS "No COOP/COEP requirements"):

| VFS | Storage | Contexts | Several connections | Sync build | Notes |
|---|---|---|---|---|---|
| IDBBatchAtomicVFS | IndexedDB | All | Yes | No (Asyncify or JSPI) | |
| IDBMirrorVFS | IndexedDB, mirrored in memory | All | (not in table) | | Database must fit in memory |
| AccessHandlePoolVFS | OPFS | Worker | No | Yes | Pre-opens a pool of access handles; one connection; files not readable as plain OPFS files |
| OPFSCoopSyncVFS | OPFS | Worker | Yes | Yes | No multi-database transactions |
| OPFSAdaptiveVFS | OPFS | Worker | Yes | No | Better where `readwrite-unsafe` exists |
| OPFSAnyContextVFS | OPFS | All | Yes | No | "Writes are very slow"; meant for read-mostly data |
| OPFSWriteAheadVFS | OPFS | Worker | Yes | Yes | Requires `readwrite-unsafe`: "only on Chromium browsers as of June 2024" |

### 5.3 Other builds

- `@journeyapps/wa-sqlite` 2.0.11 (2026-12-08): PowerSync's fork of wa-sqlite; it bundles the PowerSync SQLite extension, and its package ships additional `mc-wa-sqlite*` ("multiple-ciphers") builds [NPM] [WA-PS].
- `sql.js` 1.17.0 (2026-11-19): "uses a virtual database file stored in memory, and thus doesn't persist the changes made to the database"; databases can be imported and exported as typed arrays [SQLJS].
- `sqlocal` 0.18.0 (2026-04-25): "wraps the WebAssembly build of SQLite3" from sqlite.org and "persists data to the origin private file system" [SQLOCAL].
- `@vlcn.io/crsqlite-wasm` 0.16.0: last published 2023-12-16 [NPM].
- `@electric-sql/pglite` 0.6.4 (2026-12-21): "a WASM Postgres build" (not SQLite); its own description says "3.7mb gzipped" [NPM].

### 5.4 Download size and start-up time

Measured here on 2026-12-22 from the published npm tarballs (`gzip -9`, `brotli` default):

| Package | File | Raw | gzip | brotli |
|---|---|---|---|---|
| `@sqlite.org/sqlite-wasm` 3.55.0-build1 | `sqlite3.wasm` | 909 kB | 415 kB | 360 kB |
| | `sqlite3-bundler-friendly-*.mjs` | 674 kB | 185 kB | 148 kB |
| | `sqlite3-opfs-async-proxy.js` (only for `opfs`) | 32 kB | 10 kB | 9 kB |
| `@journeyapps/wa-sqlite` 2.0.11 | `wa-sqlite.wasm` (sync) + `.mjs` | 1122 + 105 kB | 518 + 26 kB | 435 + 23 kB |
| | `wa-sqlite-async.wasm` (Asyncify) + `.mjs` | 2279 + 112 kB | 789 + 27 kB | 609 + 24 kB |
| | `wa-sqlite-jspi.wasm` + `.mjs` | 742 + 113 kB | 361 + 27 kB | 311 + 23 kB |
| `sql.js` 1.17.0 | `sql-wasm.wasm` + `.js` | 688 + 64 kB | 336 + 22 kB | 291 + 19 kB |
| `idb` 8.0.4 | `build/index.js` | 12 kB | 3 kB | 3 kB |

- The JavaScript figures are for unminified published files; a bundler changes them. The wa-sqlite figures are for the fork's build (which includes its extension), not upstream.
- Start-up time: **not verified.** Neither sqlite.org nor wa-sqlite publishes a start-up figure; the sqlite.org "about" and "persistence" pages do not mention load time [SQ-A] [SQ-P]. The Chrome team's article gives only "SQLite Wasm is generally about as fast as Web SQL" for query speed [CR-SQ]. No measurement on an iPad was made for this note. localStorage, IndexedDB and OPFS need no download or module compilation.

## 6. Holding audio files of tens of megabytes

- localStorage: 5 MiB total, strings only [MDN-Q] [WEBDEV]. A file of tens of megabytes does not fit.
- IndexedDB: stores Blobs and Files directly [MDN-IDB]; bounded by the origin quota (§2). A stored Blob can be read back and sent as a request body from the page or a worker.
- OPFS: web.dev's guidance (theirs, not this note's) is "For file-based content, use the Origin Private File System" and "For other data, use IndexedDB" [WEBDEV]. Files can be written in pieces: via a sync access handle in a worker in all three engines, or via `createWritable()` on the main thread in Chrome, Firefox and Safari 26+ [BCD]. `getFile()` returns a `File` for upload [WK-OPFS].
- SQLite: a recording can be a BLOB column, in which case it lives inside the database file in OPFS; alternatively the database holds only a file name. No source consulted gives guidance or limits specific to large BLOBs in the WASM builds; not verified.
- Arithmetic on the §2 figures: on a device with 64 GB of total storage, 60% is about 38 GB (the Safari and Chrome origin ceiling) and Firefox's best-effort limit is 6.4 GB; a 50 MB recording is about 0.13% and 0.8% of those. The quota is an upper limit, not a guarantee [WK-23]. Eviction (§3) applies to the whole origin at once [MDN-Q].
- Recording format on Safari: MediaRecorder is supported from Safari 14.1 / iOS 14 [BCD]; "Safari 26.0 also adds support for ALAC and PCM audio in MediaRecorder" [WK-26].
- Not verified: whether Safari on iPadOS has current bugs storing large Blobs in IndexedDB. None specific to Blobs is listed in the Safari 26.0–27.3 release notes [S26] [S27] [S-PT]; the general IndexedDB fixes are in §4.2.

## 7. Uploading when the app is closed

| | Safari / iPadOS (any browser, Home Screen app) | Chrome on Android | Chrome / Edge desktop | Firefox |
|---|---|---|---|---|
| Background Sync (`SyncManager`) | No [BCD] | Yes, since 49 [BCD] | Yes, since 49 [BCD] | No [BCD] |
| Background Fetch | No [BCD] | Yes, since 74 [BCD] | Yes, since 74 [BCD] | No [BCD] |
| Periodic Background Sync | No [BCD] | Yes, since 80 [BCD] | Yes, since 80 [BCD] | No [BCD] |

(Browser-compat-data 8.1.14, last commit 2026-12-21.)

**Background Sync**

- Lets a service worker run a deferred task "once the user has a stable network connection"; MDN labels it "Limited availability" [MDN-BS, last modified 2024-04-22].
- Chrome: the `sync` event can fire after the page is closed; a failed handler is retried with exponential back-off; "the event execution time is capped"; registration is only possible while a window of the site is open; no permission prompt [CR-BS, published 2015-12-08]. The length of the cap and the number of retries are not stated there; not verified.
- WebKit's position is **oppose**: the standards-position issue was closed with "position: oppose" on 2026-11-02, citing power and privacy concerns about background execution; the closing comment says the concerns apply to Background Sync and not to Background Fetch [WK-SP14].
- Workbox's background-sync module queues failed requests in IndexedDB; where Background Sync is missing it retries the queue when the service worker starts, which "requires the page controlling the service worker to be running" [WB]. In Safari and Firefox this means the upload resumes only when the app is opened again.

**Background Fetch**

- The browser performs the transfer itself, shows progress, pauses offline, and wakes the service worker when done; MDN marks it experimental and describes only downloads [MDN-BF, last modified 2026-09-12].
- Chrome: continues after the pages are closed; on Android the browser itself can close because the OS takes over [CR-BF].
- Uploads: the original Chrome article says "Chrome's implementation currently only accepts requests without a body" [CR-BF, undated, written for Chrome 74]. The Chrome feature entry describes "a service worker based download and upload mechanism" [CS-BF], and Chromium's current source extracts a request body as a blob (`ExtractBlobHandle` in `background_fetch_manager.cc`) [CR-SRC]. Whether uploads with a body work in shipping Chrome 160 was not tested here; not verified.
- Deprecation status is unresolved. An "Intent to Ship: deprecate BackgroundFetch" was posted to blink-dev on 2025-11-25, targeting removal in Chrome 146, citing usage of "less than 0.00002% of page loads" and one visible approval [BLINK]. Against that, on 2026-12-22: Chromium `main` still lists the `BackgroundFetch` runtime feature as `status: "stable"` [CR-SRC]; browser-compat-data shows no removal version and `deprecated: false` [BCD]; and Chrome's feature tracker lists new Background Fetch work proposed for Chrome 157 [CS-BF]. The outcome of the 2025 intent could not be read (thread truncated).
- WebKit: the standards-position issue is open with no position, labelled "concerns: privacy" and "concerns: maintenance" [WK-SP149, last updated 2023-06-27]. Firefox and Safari have "No signal" of implementing it [BLINK].

**What follows directly from the table**

- On an iPad (Safari, or an installed Home Screen app) none of Background Sync, Background Fetch or Periodic Background Sync is available [BCD]. With the queue-and-replay pattern above, an unfinished upload restarts when the app is next opened [WB]. Whether a Web Push message can wake the service worker to restart an upload on iPadOS was not investigated.
- On Chrome for Android and desktop Chromium, Background Sync can restart an upload after the app is closed, within a capped execution time; Background Fetch can carry a transfer across closure, with the upload and deprecation caveats above.

## 8. Not verified

- Start-up time of any SQLite WASM build, on any device.
- Whether the 2025 intent to remove Background Fetch from Chrome was withdrawn, and whether Background Fetch accepts upload bodies in shipping Chrome.
- Chrome's exact Background Sync execution cap and retry count.
- Whether a Web Push-triggered service worker can restart an upload while the app is closed, on any platform.
- What `COEP: require-corp` demands of cross-origin resources (fonts, analytics, media) the app loads.
- Whether Safari's seven-day rule deletes OPFS data in a browser tab (OPFS is absent from WebKit's lists).
- Any `persist()` heuristic in WebKit beyond "opened as a Home Screen Web App", and whether a Home Screen app is always granted it.
- What happens to stored data when an installed app is removed (iPadOS, Android, desktop).
- Field reports of Home Screen apps losing data despite the documented exemption: WebKit asked in 2020 to be told of such cases as "a serious bug" [WK-20]; no current first-party statement was found either way.
- Current behaviour of Blobs in IndexedDB on iPadOS at tens of megabytes; no test was run.
- All MDN compatibility figures were read from the browser-compat-data repository, because MDN's rendered tables did not load in the fetch tool.

## Sources

| Tag | Source |
|---|---|
| WK-23 | WebKit blog, "Updates to Storage Policy", 2023-08-10. https://webkit.org/blog/14403/updates-to-storage-policy/ |
| WK-20 | WebKit blog, "Full Third-Party Cookie Blocking and More", 2020-03-24. https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/ |
| WK-TP | WebKit, "Tracking Prevention in WebKit" (documentation, undated). https://webkit.org/tracking-prevention/ |
| WK-OPFS | WebKit blog, "The File System Access API with Origin Private File System", 2022-02-14. https://webkit.org/blog/12257/the-file-system-access-api-with-origin-private-file-system/ |
| WK-26 | WebKit blog, "WebKit Features in Safari 26.0", 2025-09-15. https://webkit.org/blog/17333/webkit-features-in-safari-26-0/ |
| WK-PUSH | WebKit blog, "Web Push for Web Apps on iOS and iPadOS", 2023-02-16. https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ |
| WK-BUG | WebKit Bugzilla 181849, "Add to homescreen apps don't share storage with Safari". https://bugs.webkit.org/show_bug.cgi?id=181849 |
| WK-SP14 | WebKit standards-positions #14, Background Sync (closed, oppose, 2026-11-02). https://github.com/WebKit/standards-positions/issues/14 |
| WK-SP149 | WebKit standards-positions #149, Background Fetch (open). https://github.com/WebKit/standards-positions/issues/149 |
| S26 | Apple, Safari 26.0 Release Notes, 2025-09-15. https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes |
| S27 | Apple, Safari 27 Release Notes, 2026-09-14. https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes |
| S-PT | Apple, Safari point-release notes 26.1 (2025-11-03), 26.2 (2025-12-12), 26.3 (2026-02-11), 26.4 (2026-03-24), 26.5 (2026-05-11), 26.6 (2026-07-27), 27.1 (2026-10-23), 27.2 (2026-10-26), 27.3 (2026-12-14). https://developer.apple.com/documentation/safari-release-notes |
| MDN-SAB | MDN, `SharedArrayBuffer`, security requirements. https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer |
| SQLJS | sql-js/sql.js README. https://github.com/sql-js/sql.js |
| SQLOCAL | DallasHoff/sqlocal README. https://github.com/DallasHoff/sqlocal |
| MDN-Q | MDN, "Storage quotas and eviction criteria", last modified 2026-01-05. https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria |
| MDN-OPFS | MDN, "Origin private file system", last modified 2025-07-14. https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system |
| MDN-SAH | MDN, `FileSystemFileHandle.createSyncAccessHandle()`, last modified 2025-07-04. https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createSyncAccessHandle |
| MDN-IDB | MDN, "IndexedDB API", last modified 2025-04-03. https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API |
| MDN-UIDB | MDN, "Using IndexedDB", last modified 2026-09-11. https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB |
| MDN-WS | MDN, "Web Storage API", last modified 2025-02-22. https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API |
| MDN-BS | MDN, "Background Synchronization API", last modified 2024-04-22. https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API |
| MDN-BF | MDN, "Background Fetch API", last modified 2026-09-12. https://developer.mozilla.org/en-US/docs/Web/API/Background_Fetch_API |
| BCD | mdn/browser-compat-data 8.1.14 (last commit 2026-12-21): `api/SyncManager.json`, `api/BackgroundFetchManager.json`, `api/PeriodicSyncManager.json`, `api/FileSystemFileHandle.json`, `api/StorageManager.json`, `api/LockManager.json`, `api/MediaRecorder.json`, `javascript/builtins/SharedArrayBuffer.json`, `javascript/builtins/Atomics.json`, `http/headers/Cross-Origin-Embedder-Policy.json`, `webassembly/jspi.json`. https://github.com/mdn/browser-compat-data |
| WEBDEV | web.dev, "Storage for the web" (undated; notes a 2024 content update). https://web.dev/articles/storage-for-the-web |
| WD-PERSIST | web.dev, "Persistent storage" (undated). https://web.dev/articles/persistent-storage |
| SQ-P | SQLite, "Persistent Storage Options" (trunk docs). https://sqlite.org/wasm/doc/trunk/persistence.md |
| SQ-A | SQLite, "About the sqlite3 WASM subproject" (trunk docs). https://sqlite.org/wasm/doc/trunk/about.md |
| SQ-NPM | sqlite/sqlite-wasm README (official npm wrapper). https://github.com/sqlite/sqlite-wasm |
| WA | rhashimoto/wa-sqlite README. https://github.com/rhashimoto/wa-sqlite |
| WA-VFS | wa-sqlite example VFS comparison. https://github.com/rhashimoto/wa-sqlite/blob/master/src/examples/README.md |
| WA-SRC | wa-sqlite `package.json` and `Makefile` on master (version 1.2.0, SQLite 3.53.0). https://github.com/rhashimoto/wa-sqlite |
| WA-PS | powersync-ja/wa-sqlite (fork published as `@journeyapps/wa-sqlite`). https://github.com/powersync-ja/wa-sqlite |
| NPM | npm registry metadata and tarballs for `@sqlite.org/sqlite-wasm`, `wa-sqlite`, `@journeyapps/wa-sqlite`, `sql.js`, `sqlocal`, `@vlcn.io/crsqlite-wasm`, `@electric-sql/pglite`, `idb`. https://registry.npmjs.org/ |
| CR-SQ | Chrome for Developers, "SQLite Wasm in the browser backed by the Origin Private File System" (undated). https://developer.chrome.com/blog/sqlite-wasm-in-the-browser-backed-by-the-origin-private-file-system |
| CR-BS | Chrome for Developers, "Introducing Background Sync", 2015-12-08. https://developer.chrome.com/blog/background-sync |
| CR-BF | Chrome for Developers, "Introducing Background Fetch" (undated). https://developer.chrome.com/blog/background-fetch |
| CS-BF | Chrome Platform Status, features matching "Background Fetch". https://chromestatus.com/features#background%20fetch |
| CR-SRC | Chromium `main`: `third_party/blink/renderer/platform/runtime_enabled_features.json5` and `third_party/blink/renderer/modules/background_fetch/background_fetch_manager.cc`. https://github.com/chromium/chromium |
| BLINK | blink-dev, "Intent to Ship: deprecate BackgroundFetch", 2025-11-25. https://groups.google.com/a/chromium.org/g/blink-dev/c/CpXXaJh5Rq8 |
| WB | Chrome for Developers, workbox-background-sync. https://developer.chrome.com/docs/workbox/modules/workbox-background-sync |
| CRV | Chrome version history API (Android stable). https://versionhistory.googleapis.com/v1/chrome/platforms/android/channels/stable/versions |
| FXV | Mozilla product details. https://product-details.mozilla.org/1.0/firefox_versions.json |
