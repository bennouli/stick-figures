# Gruv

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

## UI components

Controls come from [shadcn/ui](https://ui.shadcn.com) (Base UI, style `base-nova`) and live in `src/components/ui`.
Add one with `npx shadcn add <name>`; the files are generated, so leave them as they come. One exception: the
overlay of `dialog` and `alert-dialog` is `bg-scrim`, where shadcn writes a palette color.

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

Storybook builds with `vite.config.ts`, minus the PWA plugin, and loads `src/index.css`, so stories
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

## Deploy

Cloudflare builds and deploys every push to `main`, and gives each pull request a preview address. The hosting config is
`wrangler.jsonc`; `npm run deploy` deploys by hand.

Analytics needs the build variable `VITE_CF_ANALYTICS_TOKEN` (the site token from Cloudflare Web Analytics), set in the Worker's
build settings. Without it the app loads no analytics script.
