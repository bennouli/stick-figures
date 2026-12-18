#!/usr/bin/env node
/**
 * lint:tokens — colors come from the semantic tokens in src/styles/theme.css and nowhere else.
 * Fails on hex and rgb()/hsl()/oklch() colors, palette color utilities, arbitrary-value brackets in
 * class names and color opacity modifiers, in src/**\/*.{ts,tsx,css} except theme.css.
 * Tailwind's default palette stays loaded, so a palette class would otherwise work silently.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white'
const COLOR_UTILITY = 'bg|text|border|ring|ring-offset|outline|fill|stroke|from|via|to|decoration|divide|shadow|caret|accent|placeholder|inset-shadow|inset-ring'

const RULES = [
  { rule: 'hex color', re: /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g },
  { rule: 'color function', re: /\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/g },
  { rule: 'palette color', re: new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${COLOR_UTILITY})-(?:${PALETTE})(?:-\\d{2,3})?(?![\\w-])`, 'g') },
  { rule: 'arbitrary value', re: /(?<![\w$.\]])[a-z][\w:-]*-\[[^\]\s]+\]/g },
  { rule: 'opacity modifier', re: new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${COLOR_UTILITY})-[a-z][\\w-]*\\/\\d{1,3}(?![\\w-])`, 'g') },
]

/** Every violation in a file's text, with its line. */
export function violations(text) {
  const out = []
  text.split('\n').forEach((line, i) => {
    for (const { rule, re } of RULES) for (const m of line.matchAll(re)) out.push({ line: i + 1, rule, text: m[0] })
  })
  return out
}

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* sources(path)
    else if (/\.(ts|tsx|css)$/.test(entry.name) && entry.name !== 'theme.css') yield path
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
  const found = [...sources(join(root, 'src'))].flatMap((path) =>
    violations(readFileSync(path, 'utf8')).map((v) => `${relative(root, path)}:${v.line}  ${v.rule}: ${v.text}`),
  )
  for (const line of found) console.error(line)
  if (found.length) {
    console.error(`\nlint:tokens: ${found.length} problem(s). Use the semantic tokens in src/styles/theme.css.`)
    process.exit(1)
  }
}
