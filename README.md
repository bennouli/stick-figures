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

## Deploy

Cloudflare builds and deploys every push to `main`, and gives each pull request a preview address. The hosting config is
`wrangler.jsonc`; `npm run deploy` deploys by hand.

Analytics needs the build variable `VITE_CF_ANALYTICS_TOKEN` (the site token from Cloudflare Web Analytics), set in the Worker's
build settings. Without it the app loads no analytics script.
