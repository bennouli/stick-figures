# Offline PWA on Next.js

Research ticket. Facts only, no recommendation. All sources were fetched on **2026-12-22**.

**Question.** How is the offline, installable behaviour kept after a move from the current Vite PWA to Next.js (App Router) on Vercel?

**How to read the sources.** Three kinds of evidence are used and marked where it matters:

- **Doc text**: the page was read as raw text (nextjs.org and vercel.com serve Markdown). Quotes are verbatim.
- **Doc summary**: the page was read through a summarising fetcher (serwist.pages.dev, alphatab.net). Statements are paraphrased; wording was not checked character by character.
- **Source**: code read from a shallow clone of `github.com/serwist/serwist` at commit `e38875b7ebf06d74c6c81cb302bec10e0bce9971` (committed 2026-11-24), or from npm registry metadata.

Nothing in this file was built or run. Section 9 lists what is therefore unverified.

## 1. What the app does today (baseline to preserve)

From this repo (`vite.config.ts`, `src/main.tsx`, `vercel.json`, `src/components/alphaTabSettings.ts`, `src/audio/metronome.ts`):

- `vite-plugin-pwa` with `registerType: 'autoUpdate'`, a manifest with `display: 'standalone'`, and Workbox precaching of `**/*.{js,css,html,svg,png,ico,woff2}`, with `maximumFileSizeToCacheInBytes` raised to 4 MiB and `**/alphaTab.worker-*` excluded.
- One HTML document. `createBrowserRouter([{ path: '*', … }])` handles every route in the browser; `vercel.json` rewrites every non-asset path to `/index.html`.
- alphaTab runs with `core.useWorkers = false` and `player.enablePlayer = false`. The font is not loaded through `core.fontDirectory`: `core.smuflFontSources` points at `${import.meta.env.BASE_URL}font/Leland.woff2` in `public/font`. Bravura is used for a few glyphs through CSS.
- The metronome starts a module worker with `new Worker(new URL('./ticker.worker.ts', import.meta.url), { type: 'module' })`.
- The installed `vite-plugin-pwa` 2.0.0 sets the Workbox default `navigateFallback: "index.html"` (source: `node_modules/vite-plugin-pwa/dist/index.js`, line 838), and this repo's config does not override it. Navigations to URLs that are not precached are therefore answered from the precached `index.html`.
- `autoUpdate` in vite-plugin-pwa forces Workbox `clientsClaim` and `skipWaiting` to true, and open tabs are reloaded when a new version is detected (doc summary: <https://vite-pwa-org.netlify.app/guide/auto-update>).

## 2. Current state of Next.js

- The current release line is **Next.js 16**; `16.5` was announced 2026-12-02 and npm `latest` is `16.5.3` (doc text: <https://nextjs.org/blog>; source: `npm view next`).
- Turbopack is the default bundler for `next dev` and `next build` since 16.0.0; webpack is opt-in with `--webpack` (doc text: <https://nextjs.org/docs/app/api-reference/turbopack>, last updated 2026-11-25).
- "In early 2027, Next.js 17 will make Turbopack the only bundler in Next.js and remove support for webpack." Next.js 16 LTS gets fixes "for at least 18 months after Next.js 17 releases in early 2027, extending support through late 2028" (doc text: <https://nextjs.org/blog/deprecating-webpack-support-as-nextjs-moves-to-turbopack>, published 2026-12-16).
- "Turbopack does not support webpack plugins." Webpack loaders are supported (doc text: same Turbopack page, "Known gaps with webpack").
- Middleware is named Proxy (`proxy.ts`) in Next.js 16 (doc text: <https://vercel.com/docs/frameworks/full-stack/nextjs>, last updated 2026-12-16).

## 3. Ways to get a service worker and a precached shell

### 3.1 What Next.js itself provides

Doc text: <https://nextjs.org/docs/app/guides/progressive-web-apps> (last updated 2026-11-23).

- Built in: the web app manifest through `app/manifest.ts` or `app/manifest.json`. Installability needs "A valid web app manifest" and "The website served over HTTPS".
- The guide's own service worker example handles push notifications only. It contains no precaching and no fetch handler.
- On offline, the guide says: "Next.js provides an experimental `useOffline` hook and matching `experimental.useOffline` config for connectivity-aware UI and automatic retries of failed navigation and Server Action requests. For full service-worker-based offline caching, one option is Serwist, which provides Next.js integration examples for both Turbopack and webpack."
- The guide gives headers for `/sw.js`, including `Cache-Control: no-cache, no-store, must-revalidate`, described as "Prevents caching of the service worker, ensuring users always get the latest version."

`experimental.useOffline` (doc text: <https://nextjs.org/docs/app/guides/offline-support>, last updated 2026-10-13, badge "Experimental"; <https://nextjs.org/docs/app/api-reference/functions/use-offline>):

- "This feature is currently experimental and subject to change, it's not recommended for production."
- It keeps failed navigations, RSC fetches, prefetches and Server Actions pending and retries them when the connection returns.
- "This feature only applies to soft navigations into prefetched routes and Server Action calls from the current page. A full page reload while offline still fails because the browser needs the network to deliver the HTML; full offline loads would need a service worker".
- It does not cache documents or assets and does not make a cold start work offline.

### 3.2 Hand-written or separately generated service worker

Doc text: <https://nextjs.org/docs/app/guides/migrating/turbopack>, section "Migrate a service worker" (last updated 2026-12-15).

- "Turbopack in Next.js 16.3 and beyond can compile and bundle an existing service worker directly from its registration call", using `navigator.serviceWorker.register(new URL('./service-worker.js', import.meta.url), { scope: '/' })`.
- "Turbopack emits the compiled worker under `/_next/static/service-worker/` with a scope-derived filename, and Next.js adds the `Service-Worker-Allowed` header automatically."
- "apps that require a fixed URL such as `/sw.js` should build the script into `public/` and register the string URL directly".
- For precache manifests: "If your webpack plugin generated the worker or inserted a precache manifest, keep that behavior in the worker or in a separate generation step. With Workbox, run `generateSW` or `injectManifest` against the files the deployed app will serve. If the manifest includes hashed build assets, generate it after those assets exist and publish the resulting worker at its registration URL."
- The same page's table maps `workbox-webpack-plugin` and "Workbox-based `next-pwa` setups" to "a separate Workbox build step", with the check "precache URLs and revisions, offline navigations, and behavior after deploying a new build."

Next.js has no built-in step that produces a precache manifest; the list of files to precache comes from a separate tool in every variant.

### 3.3 Serwist

Published versions (source: npm registry): `serwist`, `@serwist/next`, `@serwist/turbopack`, `@serwist/cli` are all `9.6.0` on `latest` (modified 2026-11-25), with a `10.0.0-preview.14` on the `preview` tag. Peer range for both Next packages: `next >=14.0.0`. The Turbopack docs page mentions "Serwist 10 and newer" for Next.js 15+; version 10 is a preview, not `latest`.

Serwist has three Next.js integrations:

| Mode | Package | Bundler | How the worker is produced | Status signal |
| --- | --- | --- | --- | --- |
| Config wrapper | `@serwist/next` (`withSerwistInit`) | webpack only ("This quick guide is meant for webpack") | webpack plugin during `next build`, writes `public/sw.js` | Depends on webpack, which Next.js 17 removes (section 2) |
| Route handler | `@serwist/turbopack` | Turbopack | A Route Handler at `app/serwist/[path]/route.ts` built with esbuild, registered at `/serwist/sw.js` | Source comment: "Workaround for Next.js + Turbopack, while plugins are still not supported. This relies on Next.js Route Handlers and file name determinism. This version is for when NOT using `cacheComponents`." |
| Configurator mode | `@serwist/next/config` + `@serwist/cli` | Either | `next build && serwist build`, a separate step after the Next.js build, writes `public/sw.js` | Introduced in Serwist 9.4; the docs say it removes the need for a separate Turbopack package |

Sources: doc summaries of <https://serwist.pages.dev/docs/next/getting-started>, <https://serwist.pages.dev/docs/next/turbo>, <https://serwist.pages.dev/docs/next/config>; source `packages/turbo/src/index.ts`, `packages/next/src/index.config.ts`.

Details read from source:

- The route-handler mode exports `dynamic = "force-static"`, `dynamicParams = false`, `revalidate = false` and `generateStaticParams`, so the worker file is prerendered at build time. It sends `Service-Worker-Allowed: /`.
- Default precache globs in both the route-handler and the configurator mode: `<distDir>/static/**/*.{js,css,html,ico,apng,png,avif,jpg,jpeg,jfif,pjpeg,pjp,gif,svg,webp,json,webmanifest}` and `public/**/*`. Font extensions are not in the first glob; files under `public/` (such as `public/font/*.woff2`) match the second.
- Configurator mode additionally globs `<distDir>/server/{app,pages}/**/*.html` unless `precachePrerendered` is `false`, and rewrites those paths to route URLs (`/index.html` to `/`, `/xxx.html` to `/xxx`). It excludes `_not-found.html`, `_global-error*`, `404.html`, `500.html`. Only `.html` files are matched; RSC payload files are not in the glob.
- The docs state the reason for configurator mode: the webpack wrapper could not automatically precache prerendered routes because it ran before prerendering.
- `maximumFileSizeToCacheInBytes` defaults to `2097152` (2 MiB) (`packages/build/src/schema/base.ts`). The current Vite config uses 4 MiB.
- URLs under `<distDir>/static/` are treated as already versioned (`dontCacheBustURLsMatching`).

## 4. What can and cannot be cached when pages are server-rendered

How Next.js navigation works (doc text: <https://nextjs.org/docs/app/getting-started/linking-and-navigating>, last updated 2026-11-17):

- "On initial and subsequent navigations, the Server Component Payload is generated on the server before being sent to the client." "HTML is also generated for the initial visit."
- Prerendering "happens at build time or during revalidation and the result is cached"; dynamic rendering "happens at request time in response to a client request."
- `<Link>` prefetch: "Static Route: the full route is prefetched. Dynamic Route: prefetching is skipped, or the route is partially prefetched if `loading.tsx` is present."

Consequences that follow directly from those statements and from Serwist's source:

- A **prerendered** route produces an `.html` file at build time, which a build-time precache manifest can list (configurator mode does). A **dynamically rendered** route has no build-time HTML; it can only be cached at runtime after a visit, or replaced by a fallback.
- App Router client navigations fetch RSC payloads, not HTML. Serwist's `defaultCache` (source: `packages/next/src/index.worker.ts`) handles them at runtime only, in production builds:
  - requests with header `RSC: 1` and `Next-Router-Prefetch: 1`: `NetworkFirst`, cache `pages-rsc-prefetch`, 32 entries, 24 hours;
  - requests with header `RSC: 1`: `NetworkFirst`, cache `pages-rsc`, 32 entries, 24 hours;
  - requests whose `Content-Type` request header includes `text/html`: `NetworkFirst`, cache `pages`, 32 entries, 24 hours;
  - other same-origin non-`/api/` requests: `NetworkFirst`, cache `others`;
  - `/_next/static/*.js`: `CacheFirst`, 64 entries, 24 hours; other `.js`: `StaleWhileRevalidate`, 48 entries, 24 hours; fonts (`woff`, `woff2`, …): `StaleWhileRevalidate`, cache `static-font-assets`, **4 entries**, 7 days;
  - `/api/auth/*`: `NetworkOnly`; other same-origin `GET /api/*`: `NetworkFirst`, cache `apis`, 16 entries, 24 hours, 10 s network timeout; cross-origin: `NetworkFirst`, 1 hour.
  - In non-production builds the whole list is one `NetworkOnly` rule.
- Runtime-cached entries exist only for URLs the user has already requested while online, and expire by the limits above. Precached entries are downloaded during the service worker's `install` event (doc summary: <https://serwist.pages.dev/docs/serwist/guide/precaching>).
- Server Actions, cookies-dependent rendering and Route Handlers that read the request run on the server per request and have no offline equivalent; `useOffline` only queues them (section 3.1).

Two distinct fallback mechanisms exist in Serwist and behave differently:

- `fallbacks.entries` (used in all Serwist Next.js guides with a `/~offline` page): serves a precached page when a strategy fails for a matching request, for example a document request. The user sees the offline page, not the app.
- `precacheOptions.navigateFallback`: "An URL that should point to a HTML file with which navigation requests for URLs that aren't precached will be fulfilled" (doc summary: <https://serwist.pages.dev/docs/serwist/core/serwist>). In source (`packages/core/src/Serwist.ts`) it registers a `NavigationRoute` bound to that precached URL, limited by `navigateFallbackAllowlist` and `navigateFallbackDenylist` (denylist wins). This is the same option the current Vite/Workbox setup uses by default (section 1). In `packages/core/src/NavigationRoute.ts` the constructor defaults are `allowlist = [/./]` and `denylist = []`, so with no lists given the route handles every navigation request. It follows that navigations to server routes (sign-in callbacks, payment return URLs, file links) are also answered from the cached shell unless a denylist pattern matches them. The vite-plugin-pwa docs describe the same effect for its `navigateFallbackDenylist` (doc summary: <https://vite-pwa-org.netlify.app/workbox/generate-sw>).

## 5. Client-side routes offline

Two routing models are possible on Next.js, with different offline properties.

**A. Keep the browser router inside one catch-all page.** Doc text: <https://nextjs.org/docs/app/guides/migrating/from-vite> (last updated 2026-09-28).

- The guide's first step keeps the app "as a purely client-side application (SPA) without migrating your existing router": an optional catch-all `app/[[...slug]]/page.tsx` with `generateStaticParams() { return [{ slug: [''] }] }`, rendering the old `App` through `next/dynamic` with `ssr: false`.
- The page "is prerendered into a static asset. It does *not* require any dynamic code."
- Next.js integrates `window.history.pushState`/`replaceState` with its router "to update the browser's history stack without reloading the page" (doc text: <https://nextjs.org/docs/app/guides/single-page-applications>, last updated 2026-12-01). Inference, not a quoted statement: navigation done by a browser router this way issues no server request by itself (with Serwist's `cacheOnNavigation` on, each pushed URL is fetched once for caching, see below).
- Only `/` is prerendered by that `generateStaticParams`. A cold start or reload on a deep URL (`/foo/bar`) is a document request for a path that has no prerendered HTML:
  - with a server (default output), `dynamicParams` is `true` by default and "Dynamic route segments not included in `generateStaticParams` are generated at request time" (doc text: <https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config/dynamicParams>, last updated 2026-11-23), which needs the network;
  - offline, such a URL is served only if the service worker maps it to the precached shell (`navigateFallback`) or it was runtime-cached earlier.
- Serwist's `cacheOnNavigation` hooks `history.pushState`/`replaceState` and posts each pushed URL to the worker to be fetched and cached; it "adds a bit of overhead due to additional network calls" (doc summary: <https://serwist.pages.dev/docs/next/configuring/cache-on-navigation>). Default is `false` for the `@serwist/next` webpack wrapper per the docs page. In source, the `SerwistProvider` components of both `@serwist/turbopack` (`packages/turbo/src/index.react.tsx`) and `@serwist/next/react`, which configurator mode uses (`packages/next/src/index.react.tsx`), default `cacheOnNavigation`, `reloadOnOnline` and `register` to `true`.

**B. Use App Router routes and `<Link>`.**

- Each navigation needs the target route's RSC payload. Offline it works only when that payload is in the client router's prefetch state or in the service worker's runtime cache (section 4). Build-time precaching in Serwist covers HTML, not RSC payloads.
- `useOffline` covers "soft navigations into prefetched routes" only and is experimental.

## 6. Export or serve a mostly client-rendered app so it starts offline, with server routes beside it

**Static export (`output: 'export'`).** Doc text: <https://nextjs.org/docs/app/guides/static-exports> (last updated 2026-12-02).

- Produces an `out` folder with "an HTML file per route"; every file is known at build time and can be precached.
- Not supported: "Dynamic Routes with `dynamicParams: true`", "Dynamic Routes without `generateStaticParams()`", "Route Handlers that rely on Request", "Cookies", "Rewrites", "Redirects", "Headers", "Proxy", "Incremental Static Regeneration", "Image Optimization with the default `loader`", "Draft Mode", "Server Actions", "Intercepting Routes".
- Route Handlers: "Only the `GET` HTTP verb is supported" and they render "a static response when running `next build`". "If you need to read dynamic values from the incoming request, you cannot use a static export."
- "A static export has no Next.js server at request time". Cache Components and Partial Prefetching "are not yet supported with static exports."
- `output: 'export'` is a whole-app setting; the PWA guide notes that with it "you will need to move from Server Actions to calling an external API, as well as moving your defined headers to your proxy." Sign-in, payment and file-link routes that read the request cannot live in the same exported app.
- `rewrites` are unsupported in an export, so the current catch-all rewrite to `/index.html` would have to come from the host (`vercel.json`) or the service worker.

**Default output with only static pages plus server routes.** This combination is not excluded by any of the above:

- A page that uses no request-time API is prerendered at build time (sections 4 and 5A), also without `output: 'export'`.
- Route Handlers, Server Actions and Proxy stay available because the app is not exported. On Vercel, server rendering runs "through Vercel Functions", with "automatic creation of Functions for SSR"; Proxy "runs as Routing Middleware" and "runs before the cache" (doc text: <https://vercel.com/docs/frameworks/full-stack/nextjs>).
- "Next.js can start as a static site or even a strict SPA where everything is rendered client-side. If your project grows, you can progressively add more server features" (doc text: SPA guide).
- Proxy runs before statically generated content is served (quoted above). Inference from that and from how service workers work, not stated by a source: a Proxy that redirects unauthenticated document requests applies to the shell URL as well unless its matcher excludes it, and a navigation answered by a service worker from its precache never reaches Proxy.
- Rendering a component only in the browser: `use(browser())` inside `<Suspense>` (React 19.3) or `next/dynamic` with `ssr: false`. "The component's module is still imported during prerendering, so code that reads `window` or `document` at the top level of a module … throws before the component renders"; with `ssr: false`, "the server skips both rendering the component and importing its module" (doc text: SPA guide).

## 7. Known to break or need care

### 7.1 Web Workers under Turbopack

- The Turbopack reference lists `new Worker()` among the expressions that accept magic comments, and has an option `turbopackWorkerAssetPrefix`: "Custom asset prefix for Web Worker URLs (entrypoint + module chunks)". No page fetched states in a dedicated sentence that `new Worker(new URL('./x.ts', import.meta.url), { type: 'module' })` is bundled; the `next-config-js/turbopack` page does not mention workers at all. The alphaTab docs state that Turbopack bundles alphaTab's workers (7.2).
- Assumption, not found in a source and not verified by a build: worker chunks are emitted under `<distDir>/static/`. If so, Serwist's default glob covers them as `.js` files (section 3.3).
- Turbopack supports `import.meta.env.BASE_URL` ("The Next.js `basePath`, with a trailing slash (`"/"` by default)"), `MODE`, `DEV`, `PROD`, `SSR`. "Custom `VITE_*` variables … are not supported"; the prefix becomes `NEXT_PUBLIC_` (doc text: Turbopack reference, from-vite guide). The current alphaTab font URL uses `import.meta.env.BASE_URL`.

### 7.2 alphaTab

npm `latest` of `@coderline/alphatab` is `1.9.0` (this repo depends on `^1.9.0`). Doc summaries: <https://www.alphatab.net/docs/getting-started/installation-react>, <https://www.alphatab.net/docs/getting-started/installation-webpack>, <https://www.alphatab.net/docs/getting-started/installation-other-bundlers>, settings pages under <https://www.alphatab.net/docs/reference/settings/core/>.

- Turbopack support is marked "since 1.9.0". Turbopack runs no webpack plugins, so `@coderline/alphatab-webpack` does not apply; alphaTab detects Turbopack and starts its workers in a form Turbopack bundles.
- Turbopack does not bundle Audio Worklets. For playback, alphaTab loads the worklet from `core.scriptFile`, an unbundled copy (`alphaTab.mjs`, `alphaTab.core.mjs`, about 2.5 MB) that a script must copy into `public/`. Without `core.scriptFile` under Turbopack, playback fails with "Could not detect alphaTab script file, cannot initialize audio worklet"; rendering still works. This repo sets `player.enablePlayer = false`.
- Assets: under Turbopack a `predev`/`prebuild` script copies `font`, `soundfont` and the `.mjs` files into `public/alphatab/`. "Next.js serves static files from public/ only, also in development."
- `core.fontDirectory` defaults to `${AlphaTabScriptFolder}/font/`, derived from the script location. `core.smuflFontSources` (since 1.6.0) sets explicit font URLs and defaults to Bravura files in `fontDirectory`. This repo sets `smuflFontSources` to an explicit URL under `public/font`, so the script-folder default is not what locates the main font today.
- `core.useWorkers` defaults to `true`; `false` renders synchronously on the UI thread. This repo sets `false`.
- Next.js `basePath` is applied to bundled workers but not to URLs into `public/`; `core.fontDirectory`, `core.scriptFile` and similar must be prefixed by hand.
- Server rendering: a `'use client'` component "is still rendered on the server and prerendered at build time"; the alphaTab guide creates the API in `useEffect` and says importing `@coderline/alphatab` on the server is safe. This repo also reads theme colours through a canvas (`src/styles/themeColor.ts`), which is browser-only.
- With webpack on Next.js: `next dev` turns chunk splitting off, so page, worker and worklet each load their own core in development.

### 7.3 Updates to a cached shell

- Serwist's guides set `skipWaiting: true` and `clientsClaim: true` in the worker. Precache updates happen in the new worker's `install` event, only changed entries are downloaded, and outdated entries are removed on `activate` when `cleanupOutdatedCaches` is set (doc summaries: precaching guide, core `Serwist` page).
- `reloadOnOnline` defaults to `true` in the `@serwist/next` wrapper (docs) and in both `SerwistProvider` components (source): it "adds an event listener that runs `location.reload()` to window's "online" event" (doc summary: <https://serwist.pages.dev/docs/next/configuring/reload-on-online>; source `packages/turbo/src/index.react.tsx`, `packages/next/src/index.react.tsx`). A reload discards in-memory state of the open page.
- No Serwist page fetched describes an automatic reload of open tabs when a new worker takes control, which is what `autoUpdate` in vite-plugin-pwa does today.
- Additional precache entries need a `revision`; the guides derive one from `git rev-parse HEAD` or a random UUID, and note that hashing each file is an alternative.
- Deployment IDs and asset URLs (doc text: <https://nextjs.org/docs/app/api-reference/config/next-config-js/deploymentId>, last updated 2026-12-03; <https://nextjs.org/docs/app/api-reference/config/next-config-js/supportsImmutableAssets>):
  - with a deployment ID, Next.js "Appends `?dpl=<deploymentId>` to static asset URLs (JavaScript, CSS, images)" and adds an `x-deployment-id` header to client navigation requests;
  - "When the client detects a mismatch between its deployment ID and the server's (via the response header), it triggers a hard navigation (full page reload) instead of a client-side navigation";
  - "When skew protection is enabled, static asset requests include a deployment-specific query parameter"; since v16.3.0, immutable assets under `/_next/static/immutable/*` are requested without `?dpl`, while "non-immutable static assets … continue to be requested with the `?dpl` query parameter … e.g. for the `public` folder".
- Serwist's precache matching ignores only search parameters matching `/^utm_/` and `/^fbclid$/` by default (source: `packages/core/src/utils/generateURLVariations.ts`); `ignoreURLParametersMatching` extends that list. Neither `dpl` nor `deploymentId` occurs anywhere in `packages/next`, `packages/turbo` or `packages/core`. The regex matchers in `defaultCache` end in `$` after the extension (for example `/\/_next\/static.+\.js$/i`).
- Vercel Skew Protection (doc text: <https://vercel.com/docs/skew-protection>, last updated 2026-12-15): "available on Enterprise and Pro plans"; enabled by default for projects created after 2024-11-19 on supported frameworks; default maximum age "12 hours on Pro and one day on Enterprise". "Skew Protection doesn't pin full-page navigations"; document requests get the latest production deployment. If the requested deployment "no longer exists or is older than the configured maximum age … Vercel ignores the requested deployment and serves the request from the deployment currently assigned to the domain."
- Whether the asset requests of a precached shell are answered from the precache when their URLs carry `?dpl=` is not established (section 9). If they are not, those requests go to the network or to a runtime cache, and the deployment-ID and skew behaviour above applies to them, as it does to requests from an old shell to server routes.

## 8. Summary table

| Approach | Service worker source | Precached at build | Works with server routes | Cold start offline | Deep-link reload offline |
| --- | --- | --- | --- | --- | --- |
| Next.js alone | none (manifest only) | nothing | yes | no | no |
| `experimental.useOffline` | none | nothing | yes | no ("would need a service worker") | no |
| `output: 'export'` + any precache tool | own or Serwist | all files in `out` | no request-reading routes, no Server Actions, no Proxy | yes, for exported routes | needs host rewrite or `navigateFallback` |
| `@serwist/next` wrapper | webpack plugin | not read from source; docs say prerendered routes are not included automatically | yes | needs shell URL cached or precached | runtime cache or fallback |
| `@serwist/turbopack` | Route Handler + esbuild | `.next/static`, `public` (source) | yes | needs shell URL cached or precached | runtime cache or fallback |
| Serwist configurator mode | `serwist build` after `next build` | `.next/static`, `public`, prerendered `.html` | yes | HTML of prerendered routes is precached (source); whether its `?dpl=` asset requests hit the precache is open (section 9) | prerendered routes only, else `navigateFallback` |
| Hand-written worker + Workbox `injectManifest` step | own | whatever the step globs | yes | depends on the worker | depends on the worker |

The two offline columns are read from documentation and source, not from a running build, and all depend on the open `?dpl=` item in section 9.

## 9. Not verified

- Whether Turbopack in 16.5 bundles this repo's module worker (`ticker.worker.ts`) unchanged, and where the chunk lands. Only indirect documentation was found.
- Whether Turbopack emits an alphaTab worker chunk when `useWorkers` is `false`, and whether it would enter the precache (the Vite config excludes it by name today).
- How `?dpl=` on asset URLs interacts with Serwist precache lookups and with the `$`-anchored `defaultCache` matchers on Vercel, and which of this app's URLs still carry `?dpl=` with immutable assets enabled. The individual facts are in 7.3; no source describes the combination, and one issue search of the Serwist repository for `dpl`, `deploymentId` and `skew` returned nothing relevant.
- Whether a `public/sw.js` written by `serwist build` after `next build` is included in a Vercel deployment output. No Vercel page was found that states it. Serwist's own `examples/next-basic-cli` uses `"build": "next build && serwist build"` with `swDest: "public/sw.js"` and `"start": "next start"`; it contains no Vercel configuration.
- Whether Serwist's `RSC` / `Next-Router-Prefetch` header matchers still match the prefetch requests of Next.js 16.5 (segment-level and partial prefetching). Serwist `main` builds against `next 16.3.8`.
- Whether `@serwist/turbopack` works with `cacheComponents` enabled; its source comment says the current version is for when it is not used.
- The exact wording of serwist.pages.dev and alphatab.net pages (read as summaries), and the contents of Serwist's `next-turbo-basic` example (not opened; of `next-basic-cli` only `package.json` and `serwist.config.js` were read).
- Whether Serwist 10 changes any default listed here; only 9.6.0 was read.
- iOS/Safari storage and install behaviour were not researched.

## 10. Sources

Next.js (doc text):

- <https://nextjs.org/blog>
- <https://nextjs.org/blog/deprecating-webpack-support-as-nextjs-moves-to-turbopack>
- <https://nextjs.org/docs/app/guides/progressive-web-apps>
- <https://nextjs.org/docs/app/guides/offline-support>
- <https://nextjs.org/docs/app/api-reference/functions/use-offline>
- <https://nextjs.org/docs/app/guides/static-exports>
- <https://nextjs.org/docs/app/guides/single-page-applications>
- <https://nextjs.org/docs/app/guides/migrating/from-vite>
- <https://nextjs.org/docs/app/guides/migrating/turbopack>
- <https://nextjs.org/docs/app/api-reference/turbopack>
- <https://nextjs.org/docs/app/api-reference/config/next-config-js/turbopack>
- <https://nextjs.org/docs/app/getting-started/linking-and-navigating>
- <https://nextjs.org/docs/app/getting-started/deploying>
- <https://nextjs.org/docs/app/api-reference/functions/generate-static-params>
- <https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config/dynamicParams>
- <https://nextjs.org/docs/app/api-reference/config/next-config-js/deploymentId>
- <https://nextjs.org/docs/app/api-reference/config/next-config-js/supportsImmutableAssets>
- <https://nextjs.org/docs/app/api-reference/adapters/immutable-static-assets>

Vercel (doc text):

- <https://vercel.com/docs/frameworks/full-stack/nextjs>
- <https://vercel.com/docs/skew-protection>

Serwist:

- Doc summaries: <https://serwist.pages.dev/docs/next/getting-started>, <https://serwist.pages.dev/docs/next/turbo>, <https://serwist.pages.dev/docs/next/config>, <https://serwist.pages.dev/docs/next/worker-exports>, <https://serwist.pages.dev/docs/next/configuring/cache-on-navigation>, <https://serwist.pages.dev/docs/next/configuring/reload-on-online>, <https://serwist.pages.dev/docs/cli>, <https://serwist.pages.dev/docs/serwist/core/serwist>, <https://serwist.pages.dev/docs/serwist/guide/precaching>
- Source at `e38875b7ebf06d74c6c81cb302bec10e0bce9971`: <https://github.com/serwist/serwist/tree/e38875b7ebf06d74c6c81cb302bec10e0bce9971> (`packages/next/src/index.worker.ts`, `packages/next/src/index.config.ts`, `packages/next/src/lib/config/utils.ts`, `packages/turbo/src/index.ts`, `packages/turbo/src/index.react.tsx`, `packages/turbo/src/lib/utils.ts`, `packages/next/src/index.react.tsx`, `packages/core/src/Serwist.ts`, `packages/core/src/NavigationRoute.ts`, `examples/next-basic-cli/`, `packages/core/src/utils/generateURLVariations.ts`, `packages/build/src/schema/base.ts`)
- npm registry metadata for `serwist`, `@serwist/next`, `@serwist/turbopack`, `@serwist/cli`

alphaTab (doc summaries, docs version 1.9.0):

- <https://www.alphatab.net/docs/getting-started/installation-react>
- <https://www.alphatab.net/docs/getting-started/installation-webpack>
- <https://www.alphatab.net/docs/getting-started/installation-other-bundlers>
- <https://www.alphatab.net/docs/reference/settings/core/fontdirectory>
- <https://www.alphatab.net/docs/reference/settings/core/smuflfontsources>
- <https://www.alphatab.net/docs/reference/settings/core/useworkers>

Other:

- <https://vite-pwa-org.netlify.app/guide/auto-update>, <https://vite-pwa-org.netlify.app/workbox/generate-sw> (doc summaries)
- `node_modules/vite-plugin-pwa/dist/index.js` of the installed version 2.0.0 (source)
