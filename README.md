# Gruv

Drum practice PWA, tablet first.

- **Metronome:** accents, subdivisions, tap tempo.
- **Exercises:** the ones that come with the app and your own, in drum notation ([alphaTab](https://www.alphatab.net)), with an editor to write them.
- **Practice routines:** exercises in an order, each with its own tempo, drawn on one sheet and practised one after the other.
- **Playback:** Play sounds an exercise with recorded drums, and a playhead moves through the notation. With a count-in,
  a loop and single drums muted, in Exercises, while practising and in the editor; in the first two also with the click
  and at any tempo. It works offline.
- **Sound sets:** sample libraries in SFZ, SF2, Hydrogen or plain WAV can be imported and used instead of the built-in
  sounds. They stay on the device.
- **Account:** optional, to have exercises and routines on several devices.
- **Next:** audio recordings with latency calibration and timing analysis.

The words the code uses are in [GLOSSARY.md](GLOSSARY.md).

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

## Sound

The metronome and playback share one audio context (`src/audio/output.ts`) and hand their sounds to the browser shortly
before they are due. An exercise becomes strokes in `src/playback/timeline.ts`; what is due when is up to `run.ts` beside it.

### The built-in sound set

The drums are [Big Rusty Drums](https://github.com/sfzinstruments/karoryfer.big-rusty-drums) by Karoryfer Samples, who gave
up their rights to the recordings ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)). Thank you! The app has a
small selection of them, mixed, cut and encoded as AAC in one zip: `src/sounds/files/big-rusty-drums.zip`, with the licence
beside it. `scripts/sounds/build.py` makes that file, and says at its top what it needs.

### Sound tests

`sound/` measures what playback sounds like in Chromium, Firefox and WebKit. The app's own modules render their sound
offline, faster than real time, and the tests look at the result: strokes and clicks on time, the hi-hat closing, silence
after Stop, muted drums, the peak of the master, the built-in set decoded without a delay, and a library of each format
imported. The space bar is tested there too, because browsers differ in what has the focus after a click.

```sh
npm run test:sound                        # bundle the test pages, then run the tests in all three
npm run test:sound -- --project=webkit    # in one of them
npm run test:sound -- playback            # one file: playback, samples or spaceBar
```

Like the screenshot tests below, they need Docker and run in the Playwright image; CI runs them too. A pass there is no pass on
an iPad: WebKit on Linux decodes with other libraries than Safari, and nothing listens to a loudspeaker.

## UI components

Controls come from [shadcn/ui](https://ui.shadcn.com) (Base UI, style `base-nova`) and live in `src/components/ui`.
Add one with `npx shadcn add <name>`; the files are generated, so leave them as they come. Five things are
changed by hand, and have to be changed again when a file is generated anew:

- `dialog` and `alert-dialog`: the overlay is `bg-scrim`, where shadcn writes a palette color.
- `button`: the size `touch`, as high as a finger needs.
- `progress`: without the transition of its bar.
- `slider`: as high as a finger needs, with a larger thumb in the color of a token.
- `sonner`: dark or light with the system setting, without shadcn's `next-themes`, and what is passed as `style` and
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

### Screenshot tests

Every story has a screenshot test at each target viewport (320, 744, 1024 and 1440 px wide), compared with a
PNG baseline in `visual/__screenshots__`. Those four show the dark theme; the light theme has one project of its
own, at 1024 px, because it changes colors and not layout. No list to keep: `visual/stories.spec.ts` reads
`storybook-static/index.json`, so a new story is a new test. The `*Interactions.spec.ts` files next to it
drive a story into states it does not start in (a modal opened, a menu closed) and take a screenshot of each.

```sh
npm run test:visual                         # build Storybook, then compare every story
npm run test:visual -- -g ui-modal          # only tests whose title matches
npm run test:visual:update -- -g ui-modal   # rewrite their baselines after an intended change
```

- Both commands need Docker. They run Playwright in the Linux image that CI uses, because text renders
  differently on every other system. Never write baselines with a Playwright on the host: they will not match.
- There is no tolerance: one moved pixel fails. Commit rewritten PNGs with the change that moved them; the
  pull request shows each as an image diff.
- A test screenshots only a finished story. It waits while the preview's Suspense fallback (`story-loading`)
  or an element with `aria-busy="true"` is on screen, and fails on a page error or a failed request. A
  widget that draws after render (a canvas, a score) sets `aria-busy="true"` until it is done.
- The tests replace the UI font with Liberation Sans, which the image has in regular and bold. The app's
  own font is the system's and differs per machine.
- A test tagged `@safari` also runs on WebKit, for bugs only Safari has.
- CI (`.github/workflows/visual.yml`) builds Storybook once, runs the tests in four shards and merges their
  results into the check `Story snapshots`. On a failure, the `playwright-report` artifact has the expected,
  actual and diff image of each test, and a trace.
- The image tag follows the `@playwright/test` version in `package.json`, locally and in CI. Updating
  Playwright can move pixels: rewrite the baselines in the same change.
