#!/usr/bin/env node
/**
 * Serves the built Storybook (storybook-static) for the screenshot tests. Node only, with no dependencies:
 * it also runs inside the Playwright image, where the repo's native build tools do not load.
 */
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PORT = 6007

const root = fileURLToPath(new URL('../storybook-static', import.meta.url))
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

if (!existsSync(join(root, 'index.json'))) {
  console.error('storybook-static/index.json is missing. Run `npm run build-storybook` first.')
  process.exit(1)
}

createServer((req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost')
  let file = normalize(join(root, decodeURIComponent(pathname)))
  if (file !== root && !file.startsWith(root + sep)) return res.writeHead(403).end()
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
  // A missing file is a 404, never the index page: a story that asks for one must fail its test.
  if (!existsSync(file)) return res.writeHead(404).end('Not found')
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
  createReadStream(file).pipe(res)
}).listen(PORT, '127.0.0.1', () => console.log(`storybook-static on http://127.0.0.1:${PORT}`))
