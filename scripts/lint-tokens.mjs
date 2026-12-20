#!/usr/bin/env node
/** lint:tokens — checks src/**\/*.{ts,tsx,css} except theme.css against the rules in tokenRules.mjs. */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { violations } from './tokenRules.mjs'

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* sources(path)
    else if (/\.(ts|tsx|css)$/.test(entry.name) && entry.name !== 'theme.css') yield path
  }
}

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const found = [...sources(join(root, 'src'))].flatMap((path) =>
  violations(readFileSync(path, 'utf8')).map((v) => `${relative(root, path)}:${v.line}  ${v.rule}: ${v.text}`),
)
for (const line of found) console.error(line)
if (found.length) {
  console.error(`\nlint:tokens: ${found.length} problem(s). Use the semantic tokens in src/styles/theme.css.`)
  process.exit(1)
}
