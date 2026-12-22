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
`localhost`, a Vercel preview deploy, or `vite --host` with HTTPS.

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
- The older primitives in `src/ui` stay until the existing screens move to shadcn.

## Deploy

Vercel detects Vite automatically: import the repo, no settings needed.
