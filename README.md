# Stick Figures

Drum practice PWA, tablet first.

- **Done:** Metronome (Web Audio, lookahead scheduling in a worker, accents, subdivisions, tap tempo)
- **Next:** Exercise format, editor and notation (alphaTab)
- **Then:** Audio recordings with latency calibration and timing analysis

## Development

```sh
npm install
npm run dev -- --host   # --host to open it on a tablet in the same network
npm run build
```

Microphone access and service workers need a secure context, so test on the tablet against
`localhost`, a Cloudflare preview deploy, or `vite --host` with HTTPS.

## Server

The Worker in `worker/` answers `/api/`: a health check, sign-in with a six-digit code sent by mail
([Better Auth](https://www.better-auth.com), users in Cloudflare D1), and sync (`/api/sync`: a push of what a
device changed, a pull of what its account holds). `npm run dev` runs it beside the app, in Cloudflare's local
runtime. Accounts are optional: without a secret, a database or (when deployed) a mail binding the account
routes and sync answer 503 `auth-not-configured`, and the app works as before.

```sh
cp .dev.vars.example .dev.vars                            # the secret and the hosts of your machine
npx wrangler d1 migrations apply stick-figures --local    # the tables, in the local database under .wrangler/
npm run dev
```

On your machine no mail is sent: the server writes each code to the terminal (`Sign-in code for …`). That is
what `AUTH_LOCAL_HOSTS` in `.dev.vars` switches on, and only while every host it names is a loopback or
private-network one. A deployed Worker never writes a code or an address to its log.

- **Tests.** `npm test` runs the app's tests in jsdom and the Worker's (`worker/**/__tests__/`) inside the
  Workers runtime, each test file on an empty local database with the migrations applied.
- **Sync.** `POST /api/sync` takes a push, `GET /api/sync` answers a pull, with at most 50 records an
  answer: while an answer says that there is more, the device pulls again from its cursor. The shapes, the
  parsers and the limits are in `src/sync/protocol.ts`, which the app imports too; the tables are in
  `migrations/0003_sync.sql`. What a sync server has to do is written once, as tests against anything that
  is a `SyncServer`: `src/test/sync.contract.ts`. `worker/__tests__/syncContract.test.ts` runs them against
  the Worker.
- **The sync run on the device** is in `src/sync/`: `requestSync()` (`sync.ts`) asks for a run, one at a
  time for the device under a Web Lock; `run.ts` carries requests between the device store and the server;
  `steps.ts` says what each answer makes of what the device holds, each step in one IndexedDB transaction.
  The app asks through `sync()` in `src/account/account.ts`, which also follows up how the run ended: when
  the app opens, comes to the front or gets its network back, and after every save and delete. The app's
  tests sync with a server in memory (`src/test/standInServer.ts`), which passes the same contract suites as
  the Worker. A test of the sync run puts a line in front of it that it can cut (`unreliable`), a test
  through the screen puts the app onto it with `src/test/account.ts`.
- **The daily cleanup** (`worker/cleanup.ts`) removes what the server no longer needs: the deletion marks
  of records deleted more than 30 days ago, the notes of mutations applied more than 30 days ago, and what
  sign-in leaves behind. A cron trigger in `wrangler.jsonc` runs it on the live Worker at 03:23 UTC. A preview
  and your machine have no cron trigger. On your machine, run it with
  `curl http://localhost:5173/cdn-cgi/handler/scheduled` while `npm run dev` is up.
- **How long a session lasts.** 90 days from its last use (`session` in `worker/authOptions.ts`). A sync request
  is a use: once a day its answer renews the browser's cookie, also when it refuses the request.
- **Limits on codes.** The numbers are in `worker/codeLimits.ts`: a code is valid for 5 minutes and for 3 wrong
  guesses; per network address 5 requests in 10 minutes (Better Auth counts them, for asking and for entering
  alike); per email address 5 codes an hour and 20 a day (counted in the table `codeRequest`). Over a limit
  the answer is 429. A code is for signing in and for nothing else: a request to send one that does not say
  `"type": "sign-in"`, or that names no valid address of at most 254 characters, is answered 400 before a code
  is made, kept or counted.
- **The account routes** under `/api/auth/` are Better Auth's own, and only the five that the app uses are there.
  `worker/accountRoutes.ts` lists them by method and path. Any other, such as one the library gains with an
  update, answers 404 `not-found` before the library sees the request. A request to one of the five is read up
  to 4 KB and answered 413 `too-large` beyond that.
- **Deleting an account.** `POST /api/auth/delete-user` with the body `{}` is Better Auth's own route. It needs
  a sign-in from the last 24 hours (`session.freshAge` in `worker/authOptions.ts`): a session that began earlier
  is answered 400 with the code `SESSION_EXPIRED`, and signing in again with a new code makes a fresh one.
  `worker/deleteAccount.ts` removes everything in one D1 batch, so all of it or none: the user's row, which
  takes its sessions, records and applied mutations with it, the record of the codes its address was sent, and
  the address's unused codes. Better Auth's own delete runs after it and finds nothing left; on D1 it has no
  transaction and could stop halfway. The route a mailed link would open (`/delete-user/callback`) is not there.
  The tests are in `worker/__tests__/deleteAccount.test.ts`.
- **Errors and the log.** An error inside the Worker answers 500 `{ "error": "server-error" }` and writes one
  line: the request and the kind of failure (`POST /api/auth/sign-in/email-otp failed: Error`). A deployed
  Worker never writes the error's own words or the query, which can repeat what the request held. On your
  machine the line also carries the error's message. The one you are most likely to meet: `Host
  "192.168.1.20:5173" is not in the allowed hosts list`, when you open the dev server from another device
  and its host is missing from `AUTH_LOCAL_HOSTS`. Better Auth's own logger is switched off (`logger` in
  `worker/authOptions.ts`); switch it on there while you debug sign-in.
- **A new table.** `npx wrangler d1 migrations create stick-figures <what it does>` writes the next numbered
  file into `migrations/`; fill in the SQL. A push to `main` applies it to the live database (see
  [Deploy](#deploy)); your machine's copy and the previews' database get it by hand. Until then a request that
  needs the new table answers 500. A Worker that is already running takes it up as soon as it is there.
- **A change to sign-in** (`worker/authOptions.ts`) that needs other tables or columns: Better Auth writes
  the migration. The command is at the top of `scripts/auth-schema.ts`.
- `wrangler dev` alone does not work on `wrangler.jsonc`, which leaves the static files' directory to the
  Vite plugin. `npm run build && npx vite preview` runs the built Worker.

## UI components

Controls come from [shadcn/ui](https://ui.shadcn.com) (Base UI, style `base-nova`) and live in `src/components/ui`.
Add one with `npx shadcn add <name>`; the files are generated, so leave them as they come. Three things are
changed by hand, and have to be changed again when a file is generated anew:

- `dialog` and `alert-dialog`: the overlay is `bg-scrim`, where shadcn writes a palette color.
- `button`: the size `touch`, as high as a finger needs.
- `sonner`: always dark, without shadcn's theme switch and its `next-themes`, and what is passed as `style` and
  `toastOptions` is added to shadcn's own instead of replacing it.

What else to know:

- shadcn's color names (`primary`, `muted`, `destructive`, …) are aliases of the app's tokens in
  `src/styles/theme.css`. There is no second palette, and the radius and font scales are Tailwind's and the app's.
- `npm run lint:tokens` checks the generated files only for where colors come from: no hex, color functions or
  palette classes, and no shadcn color name without an alias. A new component that fails needs an alias in
  `theme.css` (for instance `sidebar-*` or `chart-*`).
- App code uses the app's token names (`bg-brand`, `text-fg-muted`), not shadcn's; `lint:tokens` checks that too.
- Class names are joined with `cn` from the `cn` package, which generated components and app code import directly.
  `aliases.utils` in `components.json` names that package and not a file: it is what the CLI writes where a
  component of another registry imports `cn` from `@/lib/utils`, so no `src/lib/utils.ts` passes it on.
- The older primitives in `src/ui` stay until the existing screens move to shadcn.

## Storybook

The UI primitives in `src/ui` have stories next to them (`*.stories.tsx`).

```sh
npm run storybook         # http://localhost:6006
npm run build-storybook   # static build in storybook-static/
```

Storybook builds with `vite.config.ts`, minus the PWA and Cloudflare plugins, and loads `src/index.css`, so stories
use the same Tailwind theme tokens as the app. Stories are under `src`, so `lint:tokens` checks them too.

For screenshot tests: the static build lists every story in `storybook-static/index.json`, and
`/iframe.html?id=<story id>&viewMode=story` renders one story alone. While a story suspends, the preview
shows a fallback with the test id `story-loading`; a screenshot taken while it is on screen shows a loading state.

## Deploy

Cloudflare builds and deploys every push to `main`, and gives each pull request a preview address. The hosting config is
`wrangler.jsonc`; `npm run deploy` deploys by hand. The build writes the app to `dist/client` and the Worker to
`dist/stick_figures`, with the config that `wrangler deploy` then uses.

**Migrations.** `wrangler deploy` applies none, and neither does `npm run deploy`. For the live Worker the deploy
command does it before each deploy: `npx wrangler d1 migrations apply stick-figures --remote && npx wrangler
deploy`. That command is set in the Cloudflare dashboard, in the Worker's build settings, and not in this repo; the
vault note `Stick Figures/Infrastructure.md` describes it. When you deploy by hand, run its first half yourself
before. The previews' database, `stick-figures-preview`, gets its migrations by hand whenever a branch adds one;
the same note says how.

Analytics needs the build variable `VITE_CF_ANALYTICS_TOKEN` (the site token from Cloudflare Web Analytics), set in the Worker's
build settings. Without it the app loads no analytics script.
