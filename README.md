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
`localhost` or `vite --host` with HTTPS.

## Server

The server in `worker/` answers `/api/`: sign-in with a six-digit code sent by mail
([Better Auth](https://www.better-auth.com)) and sync. Accounts are optional; without a server the app works as before.

```sh
cp .dev.vars.example .dev.vars                            # settings for your machine only
npx wrangler d1 migrations apply stick-figures --local    # the tables, in a local database under .wrangler/
npm run dev
```

On your machine no mail is sent: the server writes each code to the terminal (`Sign-in code for …`). If it answers
`Host "192.168.1.20:5173" is not in the allowed hosts list`, add that host to `AUTH_LOCAL_HOSTS` in `.dev.vars`.

- **Tests.** `npm test` runs the app's tests in jsdom and the server's (`worker/**/__tests__/`) inside the
  Workers runtime, each test file on an empty local database with the migrations applied.
- **Sync.** The shapes, the parsers and the limits are in `src/sync/protocol.ts`, which app and server share. What
  a sync server has to do is written once, as tests against anything that is a `SyncServer`:
  `src/test/sync.contract.ts`.
- **The sync run on the device** is in `src/sync/`: `requestSync()` (`sync.ts`) asks for a run, one at a
  time for the device under a Web Lock; `run.ts` carries requests between the device store and the server;
  `steps.ts` says what each answer makes of what the device holds, each step in one IndexedDB transaction.
  The app asks through `sync()` in `src/account/account.ts`. The app's tests sync with a server in memory
  (`src/test/standInServer.ts`), which passes the same contract suites as the real one.
- **A new table.** `npx wrangler d1 migrations create stick-figures <what it does>` writes the next numbered
  file into `migrations/`; fill in the SQL and apply it to your local database as above.
- **A change to sign-in** (`worker/authOptions.ts`) that needs other tables or columns: Better Auth writes
  the migration. The command is at the top of `scripts/auth-schema.ts`.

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
