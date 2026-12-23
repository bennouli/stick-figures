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

## Storybook

The UI primitives in `src/ui` have stories next to them (`*.stories.tsx`).

```sh
npm run storybook         # http://localhost:6006
npm run build-storybook   # static build in storybook-static/
```

Storybook builds with `vite.config.ts`, minus the PWA plugin, and loads `src/index.css`, so stories
use the same Tailwind theme tokens as the app. Stories are under `src`, so `lint:tokens` checks them too.

## Deploy

Vercel detects Vite automatically: import the repo, no settings needed.
