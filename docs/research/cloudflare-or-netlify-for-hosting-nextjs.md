# Cloudflare or Netlify for hosting Next.js

Research ticket. Facts only, no recommendation. Every source was fetched on **2026-12-22**; that is the "date checked" for every claim below unless a different date is given. Text in "quotation marks" was copied from the raw page source (Markdown, HTML or PDF text), with link markup removed. Everything else is paraphrase; a paraphrase marked "(as relayed)" was read only through a fetch tool's summary of the page.

Question: can a Next.js app with a paywall be hosted for free on Cloudflare (Workers / Pages) or on Netlify, how do the two compare, and how does Vercel (Hobby, Pro) look in the same terms?

## Source list

| Key | Source |
| --- | --- |
| V-TOS | https://vercel.com/legal/terms (frontmatter: last updated 2026-10-19) |
| V-FAIR | https://vercel.com/docs/limits/fair-use-guidelines (last updated 2026-12-15) |
| V-HOBBY | https://vercel.com/docs/plans/hobby (last updated 2026-11-12) |
| V-PRO | https://vercel.com/docs/plans/pro-plan |
| V-PRICE | https://vercel.com/pricing |
| V-FNLIM | https://vercel.com/docs/functions/limitations |
| V-FNUSE | https://vercel.com/docs/functions/usage-and-pricing |
| V-REGION | https://vercel.com/docs/functions/configuring-functions/region |
| V-CACHE | https://vercel.com/docs/headers/cache-control-headers |
| V-ENV | https://vercel.com/docs/deployments/environments |
| CF-TOS | https://www.cloudflare.com/terms/ (Self-Serve Subscription Agreement, current version) |
| CF-TOS-2027 | https://www.cloudflare.com/terms-update/ (version in effect from 2027-01-15) |
| CF-DEVTERMS | https://www.cloudflare.com/service-specific-terms-developer-platform/ (last updated 2026-12-14) |
| CF-APPTERMS | https://www.cloudflare.com/service-specific-terms-application-services/ (last updated 2026-12-14) |
| CF-PRICE | https://developers.cloudflare.com/workers/platform/pricing/ (modified 2026-12-21) |
| CF-LIMITS | https://developers.cloudflare.com/workers/platform/limits/ (modified 2026-12-22) |
| CF-NEXT | https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/ (modified 2026-11-05) |
| CF-OPENNEXT | https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/ (modified 2026-10-12) |
| CF-PAGES-NEXT | https://developers.cloudflare.com/pages/framework-guides/nextjs/ (modified 2026-08-25) |
| CF-PAGES-LIM | https://developers.cloudflare.com/pages/platform/limits/ |
| CF-NODE | https://developers.cloudflare.com/workers/runtime-apis/nodejs/ |
| CF-HEADERS | https://developers.cloudflare.com/workers/static-assets/headers/ |
| CF-PREVIEWS | https://developers.cloudflare.com/workers/previews/ (modified 2026-11-30) |
| CF-VERSIONURL | https://developers.cloudflare.com/workers/configuration/previews/ |
| CF-BUILDS | https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/ |
| CF-PLACEMENT | https://developers.cloudflare.com/workers/configuration/placement/ |
| CF-HYPERDRIVE | https://developers.cloudflare.com/hyperdrive/platform/pricing/ |
| CF-NEON | https://developers.cloudflare.com/workers/databases/third-party-integrations/neon/ |
| CF-R2-PRICE | https://developers.cloudflare.com/r2/pricing/ (modified 2026-12-15) |
| CF-R2-START | https://developers.cloudflare.com/r2/get-started/ |
| CF-R2-PRESIGN | https://developers.cloudflare.com/r2/api/s3/presigned-urls/ |
| CF-R2-TOKENS | https://developers.cloudflare.com/r2/api/tokens/ |
| CF-IMAGES | https://developers.cloudflare.com/images/pricing/ |
| VINEXT | https://github.com/cloudflare/vinext (README on `main`) |
| ON-CF | https://opennext.js.org/cloudflare |
| ON-CF-CACHE | https://opennext.js.org/cloudflare/caching |
| ON-CF-ASSETS | https://opennext.js.org/cloudflare/howtos/assets |
| ON-CF-IMAGE | https://opennext.js.org/cloudflare/howtos/image |
| ON-CF-DB | https://opennext.js.org/cloudflare/howtos/db |
| ON-CF-STRIPE | https://opennext.js.org/cloudflare/howtos/stripeAPI |
| ON-CF-ISSUES | https://opennext.js.org/cloudflare/known-issues |
| ON-NETLIFY | https://opennext.js.org/netlify |
| NPM | https://registry.npmjs.org/ (package metadata: `next`, `@opennextjs/cloudflare`, `@netlify/plugin-nextjs`, `vinext`, `@vinext/cloudflare`) |
| N-SSA | https://www.netlify.com/legal/self-serve-subscription-agreement/ (PDF, last updated 2026-12-11) |
| N-AUP | https://www.netlify.com/legal/acceptable-use-policy/ (last updated 2026-11-04) |
| N-TOU | https://www.netlify.com/legal/terms-of-use/ |
| N-PRICE | https://www.netlify.com/pricing/ |
| N-CREDITS | https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/ |
| N-PAUSED | https://docs.netlify.com/manage/billing/resume-paused-projects/ |
| N-NEXT | https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/ |
| N-FNCONF | https://docs.netlify.com/build/functions/configuration/ |
| N-FNUSE | https://docs.netlify.com/build/functions/usage-and-billing/ |
| N-FNAPI | https://docs.netlify.com/build/functions/api/ |
| N-EDGELIM | https://docs.netlify.com/build/edge-functions/limits/ |
| N-HEADERS | https://docs.netlify.com/manage/routing/headers/ |
| N-CACHE | https://docs.netlify.com/build/caching/caching-overview/ |
| N-PREVIEWS | https://docs.netlify.com/deploy/deploy-types/deploy-previews/ |
| NX-DEPLOY | https://nextjs.org/docs/app/getting-started/deploying (last updated 2026-08-06) |
| NX-PLATFORMS | https://nextjs.org/docs/app/guides/deploying-to-platforms (last updated 2026-03-30) |
| NX-ADAPTERS | https://nextjs.org/blog/nextjs-across-platforms (2026-03-25) |
| NX-WEBPACK | https://nextjs.org/blog/deprecating-webpack-support-as-nextjs-moves-to-turbopack (2026-12-16) |
| NX-BLOG | https://nextjs.org/blog |
| NX-PWA | https://nextjs.org/docs/app/guides/progressive-web-apps |
| NX-PUBLIC | https://nextjs.org/docs/app/api-reference/file-conventions/public-folder |
| NEON-CHOOSE | https://neon.com/docs/connect/choose-connection |
| NEON-CF | https://neon.com/docs/guides/cloudflare-workers |
| NEON-DRIVER | https://neon.com/docs/serverless/serverless-driver |
| NEON-PRICE | https://neon.com/pricing |

## 1. State of Next.js on 2026-12-22

- Latest stable `next` on npm is **16.5.3** (published 2026-12-17). Next.js 16.5 was announced 2026-12-02. [NPM, NX-BLOG]
- Next.js 17: "In early 2027, Next.js 17 will make Turbopack the only bundler in Next.js and remove support for webpack." Next.js 16 LTS "will receive critical bug fixes and security updates for at least 18 months after Next.js 17 releases in early 2027, extending support through late 2028." [NX-WEBPACK]
- Next.js 16.2 (2026-03) shipped "a stable, public Adapter API". Verified adapters listed in the docs today are **Vercel** and **Bun** only. The deploy docs say: "Cloudflare and Netlify are working on verified adapters built on the Adapter API. In the meantime, they offer their own Next.js integrations". Those integrations "are not built on the public Adapter API and are not verified by the Next.js team, so feature support and compatibility may vary." [NX-ADAPTERS, NX-DEPLOY]
- The March 2026 post said adapters for Netlify, Cloudflare and AWS through OpenNext were "in active development, with expected releases later this year." The deploy docs page (last updated 2026-08-06) still lists them as not yet verified. [NX-ADAPTERS, NX-DEPLOY]
- Next.js' own minimum requirement: "To run Next.js, your platform needs **a Node.js server**. That's it." Server Components, Server Actions, PPR and `use cache` need response streaming; ISR and `use cache` work per instance and a shared cache is "Recommended" for multiple instances. [NX-PLATFORMS]

## 2. Terms: is a commercial (paywalled) site allowed on the free plan?

### Vercel (baseline)

- Terms of Service, section 4 "Hobby Plan": "You shall only use the Services under a Hobby plan for your personal or non-commercial use." The same section: "We reserve the right to disable or remove any Project or website deployment on the Hobby plan with or without notice at our sole discretion." [V-TOS]
- The fair-use guidelines page as fetched (last updated 2026-12-15) contains no "Commercial usage" section and no definition of commercial use; neither does the Hobby plan docs page. [V-FAIR, V-HOBBY]

### Cloudflare

- No clause restricting free plans to personal or non-commercial use was found in the Self-Serve Subscription Agreement or in the Developer Platform service-specific terms. Every occurrence of "commercial" was listed in the raw text of each: in the agreement (current and 2027-01-15 versions) the word appears only in the US-government-use section ("commercial computer software") and in the name of the arbitration rules; in the Developer Platform terms only in a sentence about "commercial email". "Non-commercial" and "personal use" do not occur. [CF-TOS, CF-TOS-2027, CF-DEVTERMS]
- The agreement does contain this restriction, section 2.2.1 (you may not): "(h) process or collect personal or business credit card information on any web property that is receiving Free Services (as defined below);" [CF-TOS]
- The version that takes effect on 2027-01-15 keeps it: "(h) process or collect personal or business credit card information on any Internet Property (as defined below) that is receiving Free Services (as defined below);" [CF-TOS-2027]
- "Free Services" are defined in section 2.6: "We may offer free or trial versions of the Services (“Free Services”) from time to time." The same section allows "termination of the Free Service by Cloudflare in our sole discretion" and says "We will have no liability for any harm or damage arising out of or in connection with any Free Services." [CF-TOS]
- Developer Platform terms (Workers, Pages, KV, D1, Durable Objects, Hyperdrive, R2 and others): "Cloudflare may temporarily limit your storage and/or the number of requests you can make or receive using the Developer Platform if processing such requests would put an undue burden on the Cloudflare network". Also: "Unlike most Cloudflare products, the Developer Platform can be used to host content." [CF-DEVTERMS]
- Application Services terms, on the CDN for non-Enterprise customers: "Cloudflare offers specific Paid Services (e.g., the Developer Platform, Images, and Stream) that you must use in order to serve video and other large files via the CDN. Cloudflare reserves the right to disable or limit your access to or use of the CDN, or to limit your End Users’ access to certain of your resources through the CDN, if you use or are suspected of using the CDN without such Paid Services to serve video or a disproportionate percentage of pictures, audio files, or other large files." [CF-APPTERMS]

### Netlify

- No clause restricting the free plan to personal or non-commercial use was found in the Self-Serve Subscription Agreement, the Acceptable Use Policy or the Terms of Use. In the raw text, "commercial" occurs in the agreement only inside "commercially reasonable"; it does not occur in the Terms of Use or the Acceptable Use Policy; "non-commercial" and "personal use" occur in none of the three. [N-SSA, N-AUP, N-TOU]
- Free plan in the agreement, section 4.1: "Customer will not be charged for use on the Free Usage Tier, and Netlify may pause the affected Services if that use exceeds the capacity included in the Free Usage Tier." [N-SSA]
- Section 5.1: "Netlify offers the Free Usage Tier at its sole discretion and may change its features, limits, or availability, or discontinue it, at any time. Netlify may suspend, disable, or remove any site or application on the Free Usage Tier at any time, with or without notice, for any reason or no reason". Also: "Netlify makes no service level commitments for it." [N-SSA]
- Acceptable Use Policy on payment data (all plans): "Users must not use Netlify Forms, Functions, Edge Functions, Async Workloads, Blobs, Netlify Database, build environments, or logs to collect, store, process, or transmit payment card account data, including primary account numbers and sensitive authentication data. Payment card data must be collected directly by a PCI DSS-compliant payment provider through a hosted payment page, iframe, redirect, or client-side tokenization." [N-AUP]
- Acceptable Use Policy on file serving (relevant to audio): users must not use the services "for purposes unrelated to building and serving websites and web applications, including general-purpose file storage or distribution, media streaming unrelated to a site". [N-AUP]

## 3. Plans, limits, and what happens at the limit

| | Vercel Hobby | Vercel Pro | Cloudflare Workers Free | Cloudflare Workers Paid | Netlify Free | Netlify Personal / Pro |
| --- | --- | --- | --- | --- | --- | --- |
| Price | $0 | $20 per developer seat per month, includes $20 monthly usage credit [V-HOBBY, V-PRO] | $0 | "minimum charge of $5 USD per month for an account" [CF-PRICE] | $0 | Personal $9/month; Pro $20/month "with unlimited members" [N-PRICE] |
| Included server usage | 1,000,000 function invocations, 4 CPU-hrs Active CPU, 360 GB-hrs provisioned memory per month [V-HOBBY] | Billed on demand against the credit: invocations $0.60 per 1M, Active CPU from $0.128/hour, memory from $0.0106/GB-hr [V-FAIR] | 100,000 Worker requests per day, 10 ms CPU per invocation [CF-PRICE] | 10M requests/month then $0.30 per million; 30M CPU-ms/month then $0.02 per million CPU-ms [CF-PRICE] | 300 credits/month, one pool for everything [N-CREDITS] | Personal 1,000 credits/month; Pro from 3,000 credits/month (5,000 for $33, 10,000 for $63, 15,000 for $95, 20,000 for $126) [N-CREDITS, N-PRICE] |
| Included static / transfer | 100 GB Fast Data Transfer, 1,000,000 CDN requests per month [V-HOBBY] | "Flat Rate CDN" [V-FAIR] | "Requests to static assets are free and unlimited."; no egress charges [CF-PRICE] | Same [CF-PRICE] | Paid from the credit pool: bandwidth 20 credits per GB, web requests 2 credits per 10,000 [N-CREDITS] | Same rates [N-CREDITS] |
| At the limit | Paused, not billed (see below) | Billed on demand; spend management configurable [V-PRO] | Worker requests fail (Error 1027) until midnight UTC; Workers, KV, D1, Durable Objects and Hyperdrive are not billed on Free. Exception: R2 needs its own subscription and bills usage above its free tier (see below) | Billed for overage; optional spending limit [CF-LIMITS] | All projects paused until next cycle; not billed (see below) | Paused unless credits are bought; auto recharge off by default [N-PAUSED] |
| Commercial-use clause | Hobby: personal or non-commercial only [V-TOS] | None found | None found; card-data clause on Free Services (section 2) [CF-TOS] | None found | None found [N-SSA] | None found |

### Vercel details

- Hobby at the limit: "As the Hobby plan is a free tier there are no billing cycles. In most cases, if you exceed your usage limits on the Hobby plan, you will have to wait until 30 days have passed before you can use the feature again." [V-HOBBY] "Vercel can pause a Hobby team that exceeds its included usage limits." A paused Hobby team "doesn't resume on its own when that period ends." [V-FAIR] "When Vercel pauses a Hobby team, all new and existing deployments stay paused until you take action." [V-FNUSE]
- Other Hobby inclusions per month: 10 GB Fast Origin Transfer, 5,000 image transformations, 300,000 image cache reads, 100,000 image cache writes; 200 projects; 100 deployments per day; 1 hour of runtime logs. [V-HOBBY]
- Pro: "Every Pro plan has $20 in monthly credit." "Once you have used your monthly credit, Vercel bills additional usage on-demand." Developer seats cost "$20 per user / month", viewer seats are free. [V-PRO, V-HOBBY]
- The pricing page, as relayed by the fetch tool, also lists for Hobby 1M ISR reads and 200K ISR writes per month and 1 GB Blob storage, and a time-limited promotional bundle ending Jan 3. [V-PRICE]

### Cloudflare details

- Free plan at the request limit: "Accounts on the Workers Free plan have a daily request limit of 100,000 requests, resetting at midnight UTC. When a Worker exceeds this limit, Cloudflare returns **Error 1027**." Per route, "Fail open" "Bypasses the Worker. Requests behave as if no Worker is configured." and "Fail closed" "Returns a Cloudflare `1027` error page." [CF-LIMITS]
- Free plan at the CPU limit: "When a Worker exceeds its CPU time limit, Cloudflare returns Error 1102 to the client with the message `Worker exceeded resource limits`." [CF-LIMITS]
- Cloudflare's own statement on typical CPU use: "The average Worker uses approximately 2.2 ms per request. Heavier workloads that handle authentication, server-side rendering, or parse large payloads typically use 10-20 ms." The Free limit is 10 ms per HTTP request. [CF-LIMITS]
- Workers Paid: 5 minutes maximum CPU per HTTP request, default 30 seconds. A version uploaded while on Free keeps the Free CPU default after upgrading; a new deploy is needed. [CF-LIMITS]
- Free-plan allowances for the storage products a Next.js deployment may bind:
  - Workers KV: 1,000 writes, deletes and list requests per day each (Paid: 1 million/month then $5.00/million). [CF-PRICE]
  - D1: "available on both the Workers Free and Workers Paid plans"; Free: 5 million rows read/day, 100,000 rows written/day, 5 GB total. [CF-PRICE]
  - Durable Objects: "available both on Workers Free and Workers Paid plans"; on Free "Only Durable Objects with SQLite storage backend are available"; Free: 100,000 requests/day, 13,000 GB-s/day duration. [CF-PRICE]
  - Hyperdrive: "included in both the Free and Paid Workers plans"; Free: 100,000 database queries/day; "If you exceed any one of these limits, further operations of that type will fail with an error." [CF-HYPERDRIVE]
  - R2 free tier per month: 10 GB-month storage, 1 million Class A operations, 10 million Class B operations, egress free. [CF-R2-PRICE]
  - Images: "On the Free plan, you can request up to 5,000 unique transformations each month for free." After that "New transformations will return a `9422` error" and "You will not be charged for exceeding the limits in the Free plan." [CF-IMAGES]
- R2 needs a subscription added through a checkout flow even for free usage: "You need a Cloudflare account with an R2 subscription." "Complete the checkout flow to add an R2 subscription to your account." "R2 is free to get started with included free monthly usage. You are billed for your usage on a monthly basis." Usage above the free tier is billed (Standard storage $0.015/GB-month, $0.0185 for subscriptions starting on or after 2027-01-01; Class A $4.50/million; Class B $0.36/million). [CF-R2-START, CF-R2-PRICE]
- Workers Builds (Git-connected CI): Free 3,000 build minutes/month, 1 concurrent build, 20-minute timeout; Paid 6,000 minutes then $0.005/minute, 6 concurrent. [CF-BUILDS]

### Netlify details

- Credit rates: production deploy 15 credits each; Deploy Previews or branch deploys 0 credits; compute 10 credits per GB-hour; bandwidth 20 credits per GB; web requests 2 credits per 10,000. Failed deploys and rollbacks consume none. [N-CREDITS, N-PRICE]
- Free plan is listed with "300 credits/month" and "Hard limit"; credit purchase and auto recharge are "N/A" on Free. [N-CREDITS]
- At the limit: "When a Netlify team account uses up its monthly usage limit, all projects owned by that team enter a paused state until the start of the next billing cycle or until you increase your usage limits by upgrading your plan." Visitors "will find a message that says `Site not available`". "In addition, all deploys will pause, including Deploy Previews and branch deploys." "The free plan does not allow you to purchase more credits." [N-PAUSED]
- Paid plans: auto recharge "off by default"; rates "**Personal plan**: 500 credits for $5" and "**Pro plan**: 1500 credits for $10". [N-PAUSED]
- Compute metering: "The default memory allocation for Netlify Functions is 1024 MB (1 GB). For example, if the total runtime of all function invocations across your team is two hours, you will be billed for two GB-Hour units." [N-FNUSE]
- The pricing page also states notifications are sent "at 50%, 75%, and 100% of usage". [N-PRICE]

## 4. How Next.js 16 runs on each platform

### Vercel

- Listed as a verified adapter; "Vercel's adapter uses the same public API as every other adapter." [NX-DEPLOY, NX-PLATFORMS]

### Cloudflare

Three documented paths exist; Pages is no longer the full-stack path.

1. **vinext (Cloudflare's recommended path).** "Cloudflare recommends vinext as the default way to run Next.js applications on Cloudflare Workers." [CF-NEXT]
   - It is not the Next.js build. README: "Run Next.js applications on Vite, with Cloudflare Workers as the primary deployment target." and "vinext is a Vite plugin that reimplements the public Next.js API — routing, server rendering, `next/*` module imports, the CLI — so you can run Next.js applications on Vite instead of the Next.js compiler toolchain." Listed as not supported: "**Turbopack/webpack configuration** — This runs on Vite. Use Vite plugins instead of webpack loaders/plugins." [VINEXT]
   - Status statements differ by source. Cloudflare docs (modified 2026-11-05): "vinext is in beta. Before adopting it for an existing production application, run the compatibility check from your project directory and review the vinext compatibility dashboard". npm: `vinext` latest is 1.4.9 (2026-12-14), with a separate `beta` tag at 1.0.0-beta.0. README FAQ "Can I use this in production?": "You can, with caution. vinext has known compatibility gaps and has not yet been battle-tested across the full range of production Next.js workloads." [CF-NEXT, NPM, VINEXT]
   - Version target: "**Latest Next.js only.** Targets Next.js 16.x. No support for deprecated APIs from older versions." "~94% of the Next.js 16 API surface has full or partial support." [VINEXT]
   - Cloudflare's table marks App Router (including route handlers), Server Actions, SSR with streaming, ISR, and "Middleware and proxy routes" ("Includes `middleware.ts` and `proxy.ts`") as Supported; "`next/*` imports" as "Mostly supported"; "Image optimization" as "Partially supported" ("Cloudflare image optimization is available at request time."). [CF-NEXT]
   - Gaps named in the README: "`\"use cache\"` is partially implemented, but full `cacheComponents` behavior is still incomplete. Cache profiles, tags, partial shells, resume behavior, prefetching, and some dev/build cache semantics do not yet match Next.js in every case."; the `images` config is "Parsed but not used for optimization"; "Google Fonts are loaded from the CDN, and local font CSS is injected at runtime rather than extracted during the build." [VINEXT]
   - Caching: "The cache is pluggable. The default `MemoryCacheHandler` works out of the box. Swap in your own backend for production." `kvDataAdapter()` "backs the data cache (`fetch`, `unstable_cache`, `\"use cache: remote\"`) with a Workers KV namespace. As in Next.js, plain `\"use cache\"` stays in each isolate's memory." [VINEXT]
   - Rendering default differs: "Next.js statically pre-renders pages at build time (making builds slower but production serving faster for static content), while vinext server-renders all pages" (sentence continues in the README). [VINEXT]
   - Requires Node >= 22 to build. [NPM]
2. **OpenNext adapter (`@opennextjs/cloudflare`).** Cloudflare docs: "Cloudflare recommends vinext instead of OpenNext for new Next.js applications on Cloudflare Workers. Use this guide to maintain an existing OpenNext application." "Wrangler automatic configuration uses vinext for Next.js projects. To use OpenNext, configure the adapter manually." [CF-OPENNEXT]
   - It adapts the real build: OpenNext "adapts the output of `next build`". [CF-OPENNEXT]
   - Versions: "All minor and patch versions of Next.js 16 and the latest minor of Next.js 15 are supported. The minimum versions are raised when Next.js releases security fixes." Latest adapter on npm is 1.21.2 (2026-12-18) with peer dependency `next: >=15.5.31 <16 || >=16.5.2` and `wrangler: ^4.160.1`. [ON-CF, NPM]
   - Runtime: "your app should use the Node.js runtime" (not the Edge runtime). [ON-CF]
   - Features listed as supported by OpenNext: App Router, Route Handlers, dynamic routes, SSG, SSR, Middleware, "Node Middleware (i.e. proxy.ts in Next.js 16) - experimental support since @opennextjs/cloudflare 1.20.3", image optimization (through Cloudflare Images), PPR, Pages Router, ISR, `after`, Composable Caching (`'use cache'`), Turbopack. [ON-CF]
   - Server Actions are not in the OpenNext list but Cloudflare's OpenNext page lists "Server Actions | Supported". The same Cloudflare page (modified 2026-10-12) says "Node.js in Middleware | Not yet supported", which conflicts with the OpenNext page's "experimental support". [CF-OPENNEXT, ON-CF]
   - Turbopack builds require a current adapter: "You are likely using an older version of the OpenNext adapter with Turbopack builds. Please upgrade @opennextjs/cloudflare to the latest version for Turbopack support, or use Webpack builds." (troubleshooting page, https://opennext.js.org/cloudflare/troubleshooting)
   - Caching and revalidation need Cloudflare storage bindings. For a small site with revalidation the docs prescribe: "Incremental Cache: use R2 to store the data", "Queue: use a Queue backed by Durable Objects", "Tag Cache: D1NextModeTagCache". An SSG-only site can use the read-only Static Assets incremental cache: "Revalidation is not supported with this cache". On KV: "We do not recommend using KV because it is eventually consistent." [ON-CF-CACHE]
   - Image optimization: "To enable image optimization, you must either define an image binding or use a custom loader." The binding is Cloudflare Images; the `minimumCacheTTL` configuration "is not supported." [ON-CF-IMAGE]
   - Stripe SDK: "the default http client implementation is based on node:https which is not implemented on Workers"; use `Stripe.createFetchHttpClient()`. [ON-CF-STRIPE]
   - Windows: "Windows full support is not guaranteed". [ON-CF]
   - The only item on the known-issues page concerns the caching Durable Objects not working in local development (as relayed). [ON-CF-ISSUES]
3. **Cloudflare Pages.** The Pages Next.js guide now says: "Cloudflare recommends vinext on Workers for full-stack Next.js applications" and "To deploy a static Next.js export to Pages, refer to Static site". [CF-PAGES-NEXT] OpenNext notes that the older `@cloudflare/next-on-pages` "only supports the \"Edge\" runtime". [ON-CF]

### Netlify

- Adapter: "Netlify supports all major Next.js features with zero configuration, via our open-source OpenNext adapter" (package `@netlify/plugin-nextjs`, latest 5.16.13 on npm, 2026-12-18). It is installed automatically; "This adapter is thoroughly tested with every Next.js release." [N-NEXT, NPM]
- Versions: "We recommend that you don't pin the adapter version. We actively maintain the adapter to support all Next.js versions starting from version 13.5 and, if you don't pin the version, we will automatically update the adapter to the latest version on each project build for you." No upper version is stated on the page. OpenNext's Netlify page gives the prerequisite as Next.js 13.5 and later, up to the latest stable version (as relayed). [N-NEXT, ON-NETLIFY]
- Netlify's support table marks all of these "Full Support": App Router, SSR, ISR, SSG, React Server Components, Server Actions, Response Streaming, `next/after`, Middleware, Route Handlers, Image Optimization, Redirects and rewrites, Internationalization, Skew Protection, Draft Mode, "Turbopack | Full Support (dev and build)", Cache Components. [N-NEXT]
- How it maps: the adapter "Provisions a serverless Netlify Function for handling: Server-Side Rendering (SSR), Incremental Static Regeneration (ISR), Partial Prerendering (PPR), Route handlers or API routes, and Server Actions." and "Provisions a Netlify Edge function for fast execution of Next.js Middleware at the edge." [N-NEXT]
- SSG note: "Pre-rendered pages are stored in Next.js route cache, and fetched from the route cache by a function invocation when first accessed after a deploy." [N-NEXT]
- Caching: "static page responses are automatically cached at the edge and can be revalidated by path or by tag." Image optimization uses Netlify Image CDN by default. [N-NEXT]
- Limitations listed by Netlify (verbatim):
  - "**Edge Runtime Support:** SSR pages using the edge runtime run in your functions region with the Node.js runtime, rather than in edge locations. No functionality is missing."
  - "**Rewrite Limitations:** Rewrites in Next.js configuration can't point to static files in the public directory."
  - "**Middleware Execution Order:** Headers and redirects are evaluated after middleware, differing from stand-alone Next.js behavior."
  - "**Node.js Middleware:**" "C++ Addons are not supported," "Filesystem is not supported."
  - "Open issues are documented in the end-to-end test report page" (https://runtime-e2e-report.netlify.app/). [N-NEXT]
- The word "proxy" does not appear on Netlify's Next.js page in the Next.js 16 `proxy.ts` sense; the page speaks only of "Middleware" and "Node.js Middleware". [N-NEXT]
- pnpm projects need hoisting configured (a `PNPM_FLAGS` environment variable "with a value of --shamefully-hoist", or public hoisting). [ON-NETLIFY]

## 5. Limits on server code

| | Vercel | Cloudflare Workers | Netlify |
| --- | --- | --- | --- |
| Runtime | Node.js functions [V-FNLIM] | workerd isolates with Node.js compatibility layer [CF-NODE] | Node.js functions; runtime "must be a valid AWS Lambda runtime for Node.js", fallback Node.js 24 [N-FNCONF]; middleware in Edge Functions [N-NEXT] |
| Run time | Max duration Hobby 300 s; Pro 300 s default, 800 s max [V-FNLIM] | CPU: Free 10 ms, Paid 30 s default / 5 min max per request; wall time for HTTP not limited [CF-LIMITS, CF-PRICE] | Synchronous 60 s; background 15 min; scheduled 30 s. Edge Functions: 50 ms CPU per request, 40 s response-header timeout [N-FNCONF, N-EDGELIM] |
| Memory | Hobby 2 GB / 1 vCPU; Pro up to 4 GB [V-FNLIM] | 128 MB per isolate, both plans [CF-LIMITS] | 1024 MB default; 1024-4096 MB configurable on credit-based Pro and Enterprise only. Edge Functions 512 MB per set [N-FNCONF, N-FNUSE, N-EDGELIM] |
| Bundle size | 250 MB uncompressed ("These limits are enforced by AWS") [V-FNLIM] | 64 MiB uncompressed on both plans; "There is no compressed size limit."; startup must finish within 1 second [CF-LIMITS] | Edge Functions 20 MB after compression [N-EDGELIM]; function bundle size limit: see Not verified |
| Payload | Request body 4.5 MB default; non-streamed response 4.5 MB [V-FNLIM] | See Not verified | Buffered request/response 6 MB (binary effectively 4.5 MB); streamed response 20 MB [N-FNCONF] |
| Other | | Subrequests per invocation: Free 50, Paid 10,000; 6 simultaneous open connections; static asset files per Worker version: 20,000 (Free) / 100,000 (Paid); 25 MiB per file (file size as relayed) [CF-LIMITS] | |

Cloudflare Node.js API compatibility:

- "For compatibility dates of `2026-08-04` or later, Workers enables both `nodejs_compat` and `nodejs_compat_v2` by default." Earlier dates need the `nodejs_compat` flag. [CF-NODE]
- Built-in APIs are marked supported or partially supported per module (for example Crypto supported; DNS, TLS/SSL, OS, Module partially supported). "Some Node.js modules are available as non-functional stubs. A stub can be imported or required, but does not provide a working implementation". Unsupported APIs are polyfilled through unenv so that packages import, "even if certain methods are not supported." [CF-NODE]
- "Workers cannot load Node-API addons, so importing one into Worker code fails the build or the request." [VINEXT]
- OpenNext on database clients: "you don't want to have a global client." "Instead of creating a global client, you should create a new client for each request." Its node-postgres example sets `maxUses: 1`. The related runtime error is listed in troubleshooting as "Error: Cannot perform I/O on behalf of a different request." [ON-CF-DB]

## 6. Regions

- **Vercel:** "New projects default to Washington, D.C., USA (`iad1`)." The default region can be changed in the dashboard, `vercel.json` or CLI. Hobby: "Single region"; "Pro and Enterprise teams can deploy Vercel Functions to multiple regions." [V-REGION]
- **Cloudflare:** "By default, Workers and Pages Functions run in a data center closest to where the request was received." Placement can be set to `smart`, an explicit cloud region (for example `aws:us-east-1`), or a host to probe. "Smart Placement is available on all Workers plans." [CF-PLACEMENT]
- **Netlify:** "By default, Netlify deploys functions for new sites to `cmh` (Ohio)". Changing the region "is available on all Pro and Enterprise plans." Self-serve regions include `dub` (Ireland), `fra` (Frankfurt), `lhr` (London) and nine others. "Each function runs in exactly one region." Middleware runs in Edge Functions at the edge. [N-FNCONF, N-NEXT]

## 7. Preview deploys

- **Vercel:** "Other branches, pull requests, and `vercel` without `--prod` create preview deployments". Vercel adds `X-Robots-Tag: noindex` to preview deployments. Vercel Authentication for preview deployments is included on Hobby; password protection is a paid Pro add-on ($20 per month per protected project). [V-ENV, V-HOBBY]
- **Cloudflare:** "**Previews** give each branch an isolated, production-like environment under the same Worker." Created with `npx wrangler preview` (needs Wrangler 4.135.0 or later). "Previews do not inherit production settings." "Cloudflare automatically provisions a new Durable Object namespace" per Preview; "KV, D1, R2, and other resources are isolated when you bind the Preview to a separate resource." "Preview URLs are public by default. Use Cloudflare Access to require sign-in." Limits: 100 Previews per Worker on Free, 500 on Paid. [CF-PREVIEWS]
  - The older mechanism, Version URLs, "runs one uploaded version against your production resources", and "Version URLs are not generated for Workers that implement a Durable Object". OpenNext's revalidation queue and sharded tag cache are Durable Objects. [CF-VERSIONURL, ON-CF-CACHE]
- **Netlify:** Deploy Previews and branch deploys cost 0 credits. The pricing page lists "Unlimited deploy previews" on Free. "Netlify adds an `X-Robots-Tag: noindex` header to Deploy Previews." Password-protected projects and basic-auth headers are listed as not included on Free and Personal. When the account is paused, "all deploys will pause, including Deploy Previews and branch deploys." [N-CREDITS, N-PRICE, N-PREVIEWS, N-PAUSED]

## 8. Service worker file and static assets (precached PWA shell)

Next.js itself:

- `public/` files: "Next.js cannot safely cache assets in the `public` folder because they may change. The default caching headers applied are: `Cache-Control: public, max-age=0`". [NX-PUBLIC]
- The current PWA guide registers the worker with `navigator.serviceWorker.register(new URL('../lib/service-worker.js', import.meta.url), { scope: '/', updateViaCache: 'none' })` and, in its security section, sets headers for `source: '/sw.js'` in `next.config.js` `headers()` including `Cache-Control: no-cache, no-store, must-revalidate`. [NX-PWA]

Per platform:

- **Vercel:** "The default value is `cache-control: public, max-age=0, must-revalidate`". For content-hashed assets, `max-age=31536000, immutable`: "Frameworks like Next.js set this automatically." [V-CACHE]
- **Cloudflare (OpenNext):** `public/` and `_next/static` are served by Workers Static Assets, not by the Worker. "The worker doesn't run in front of static assets, so the headers option of next.config.ts doesn't apply to public files (public) and immutable build files (like _next/static)." Default header on static assets: "`Cache-Control: public, max-age=0, must-revalidate`", plus an `ETag`. Custom headers go in `public/_headers`; OpenNext tells users to add `/_next/static/*` with `Cache-Control: public,max-age=31536000,immutable` there themselves. [ON-CF-CACHE, CF-HEADERS]
  - `_headers` limits: "You may define up to 100 header rules. Each line in the `_headers` file has a 2,000 character limit." [CF-HEADERS]
  - "Custom headers defined in the `_headers` file are not applied to responses generated by your Worker code, even if the request URL matches a rule defined in `_headers`." [CF-HEADERS]
  - With the default `run_worker_first=false`, "requests are intercepted before reaching the worker and are not billed"; this is the option "when you do not need to serve assets behind the middleware or Next rewrites and headers from the Next config". With `run_worker_first=true`, "all the requests will reach the Worker and be billed". [ON-CF-ASSETS]
  - Consequence stated by the sources: static files (including a service worker file in `public/`) are served without passing through the proxy/middleware unless `run_worker_first` is enabled for them. [ON-CF-ASSETS]
- **Netlify:** static assets default to "`Cache-Control: public, max-age=0, must-revalidate`" for browsers and `Netlify-CDN-Cache-Control: public, s-maxage=31536000, must-revalidate` for the CDN; "all new deploys invalidate the cache for the given deploy context by default." [N-CACHE]
  - "Custom headers apply only to files Netlify serves from our own backing store. If you are proxying content to your site or dealing with a URL handled by a function or edge function such as a server-side rendered (SSR) page, custom headers won't be applied to that content." [N-HEADERS]
  - Edge Functions limits page: "If a site is using Netlify's Custom Headers, including basic authentication headers, they will not apply to edge functions." Next.js middleware runs as an Edge Function. [N-EDGELIM, N-NEXT]
  - "Headers and redirects are evaluated after middleware, differing from stand-alone Next.js behavior." [N-NEXT]
  - Skew protection for old client bundles is supported but opt-in (environment variable `NETLIFY_NEXT_SKEW_PROTECTION` set to `true`). [N-NEXT]

## 9. Reaching Postgres (Neon) and an S3-compatible store (R2)

Neon's connection guide maps platforms to drivers: Vercel (Fluid) uses `pg` with `@vercel/functions`; Cloudflare + Hyperdrive uses `pg` with Hyperdrive; Cloudflare Workers without Hyperdrive and Netlify use `@neondatabase/serverless`. [NEON-CHOOSE]

- **Vercel:** "Vercel Fluid keeps functions warm long enough to reuse TCP connections". [NEON-CHOOSE]
- **Cloudflare:** "You can connect to Neon using Hyperdrive (recommended), or using the Neon serverless driver, `@neondatabase/serverless`." [CF-NEON] Neon: "Hyperdrive is the recommended approach"; "When using Hyperdrive with Neon, use native Postgres drivers like node-postgres or Postgres.js instead of the Neon serverless driver." The Hyperdrive connection string must have Neon's own connection pooling turned off. [NEON-CF] Hyperdrive on the Free plan allows 100,000 queries per day, after which queries fail. [CF-HYPERDRIVE]
- **Netlify:** Neon lists `@neondatabase/serverless` (HTTP for one-shot queries; WebSockets "only if you need interactive transactions, sessions, or compatibility with node-postgres"). [NEON-CHOOSE, NEON-DRIVER] Netlify functions default to US East (Ohio) and the region can only be changed on Pro and Enterprise. [N-FNCONF]
- **Neon Free plan** (as listed on its pricing page): $0, "no credit card required", 100 CU-hrs monthly per project, 1 GB of storage per project, 5 GB of egress per project. [NEON-PRICE]

R2:

- From any platform through the S3 API: create an R2 API token to get an Access Key ID and Secret Access Key, and "configure the `endpoint` in your S3 client to `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`." [CF-R2-TOKENS]
- From a Worker, a bucket can also be bound directly, but "The R2 Workers API binding cannot generate presigned URLs, so you must sign them with an S3 client. Inside a Worker, you can use `aws4fetch`". [CF-R2-PRESIGN]
- Presigned URLs: operations GET, PUT, HEAD or DELETE; "Timeout from 1 second to 7 days (604,800 seconds)". [CF-R2-PRESIGN]
- R2 egress is free on all tiers; operations and storage above the free tier are billed. [CF-R2-PRICE]

## Not verified

- Whether redirecting to, or embedding, a payment provider's hosted checkout counts as to "process or collect personal or business credit card information" under Cloudflare section 2.2.1(h), and whether a site on Workers Free behind an otherwise free Cloudflare zone, or on the $5 Workers Paid plan with a Free-plan zone, counts as a web property "receiving Free Services". No Cloudflare statement interpreting the clause was found.
- Vercel's definition of "commercial" for the Hobby plan. A web search summary claimed the fair-use page has a "Commercial usage" section; the page fetched today does not contain one, and no current official definition was found.
- Whether Netlify or Cloudflare apply any unwritten commercial-use policy to free plans; only the absence of a written clause in the listed documents was checked. Cloudflare's other service-specific terms and its website terms were not read.
- Whether a real Next.js 16 app's server rendering fits in the 10 ms CPU limit of Workers Free. Only Cloudflare's general "10-20 ms" statement for SSR workloads was found; nothing measured.
- Which default fail mode (open or closed) applies when Workers Free hits 100,000 requests/day for a Worker with static assets on a `workers.dev` or custom domain.
- vinext's per-module compatibility results (the dashboard at https://vinext.dev/compatibility was not fetched), how vinext serves `public/` files and a service worker file, whether `next.config` `headers()` apply to them under vinext, and which storage bindings vinext's ISR needs on the Free plan. Whether vinext will track Next.js 17.
- The reason Cloudflare's docs call vinext "beta" while npm and the README show 1.x releases; the two statements were not reconciled.
- Whether OpenNext for Cloudflare or Netlify has been moved onto the Next.js Adapter API, their published pass rates on the Next.js adapter test suite, and any statement from either about Next.js 17 support. The Netlify end-to-end test report page was not fetched.
- The conflict between Cloudflare's page ("Node.js in Middleware | Not yet supported") and OpenNext's page (experimental `proxy.ts` support since 1.20.3) was not resolved by testing.
- Whether the full OpenNext-on-Cloudflare cache setup (R2 + Durable Object queue + D1) stays within Free-plan allowances for a given traffic level, and the relayed OpenNext claims marked "(as relayed)" above, which were read through the fetch tool rather than from raw text.
- On Netlify: whether `next.config` `headers()` are applied to files in `public/` (such as a service worker file) and to `_next/static`; the exact headers a deployed Next.js site returns for those files; the size limit for a function bundle; Edge Function invocation limits under credit-based plans; and how many credits a typical server-rendered request costs (only the rates were found).
- On Vercel: the exact response headers for a service worker file in `public/` on a deployed Next.js app (only platform and framework defaults were found), and the items taken from the pricing page through the fetch tool (ISR read/write allowances, Blob storage, promotional bundle).
- Whether adding the R2 subscription requires a payment method on file (the docs say only "Complete the checkout flow").
- Whether Cloudflare treats audio served from R2 or from Workers static assets as covered by the "Paid Services" wording of the CDN clause when the account pays nothing, and what "disproportionate" means.
- Whether files under `_next/static` from earlier deploys stay reachable after a new deploy on Cloudflare (OpenNext or vinext) and on Vercel; for Netlify only the opt-in skew protection statement was found. This affects a precached shell that references old hashed files.
- Request/response body size limits on Workers, and whether Neon's Free plan terms restrict commercial use (Neon's terms were not fetched).
- Netlify's Free-plan features beyond those quoted (for example custom-domain or team-member limits) and Netlify Personal/Pro seat rules beyond "with unlimited members" for Pro.
- Nothing in this file was tested by deploying; all statements come from the vendors' published pages on the date checked.
