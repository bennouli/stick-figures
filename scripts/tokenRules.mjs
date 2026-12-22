/**
 * Rules for lint:tokens — colors come from the semantic tokens in src/styles/theme.css and nowhere else.
 * Fails on hex and rgb()/hsl()/oklch() colors, palette color utilities, arbitrary-value brackets in
 * class names and color opacity modifiers, in src/**\/*.{ts,tsx,css} except theme.css.
 * Tailwind's default palette stays loaded, so a palette class would otherwise work silently.
 * The shadcn/ui components in src/components/ui are generated and keep shadcn's own class names: only the
 * rules on where a color comes from apply there, not those on arbitrary values and opacity modifiers.
 */
const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white'
const COLOR_UTILITY = 'bg|text|border|border-[trblxyse]|ring|ring-offset|outline|fill|stroke|from|via|to|decoration|divide|shadow|caret|accent|placeholder|inset-shadow|inset-ring'

const RULES = [
  { rule: 'hex color', generated: true, re: /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g },
  { rule: 'color function', generated: true, re: /\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/g },
  { rule: 'palette color', generated: true, re: new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${COLOR_UTILITY})-(?:${PALETTE})(?:-\\d{2,3})?(?![\\w-])`, 'g') },
  { rule: 'arbitrary value', re: /(?<![\w$.\]])(?:[a-z][\w:-]*-(?:\[[^\]\s]+\]|\(--[^)\s]+\))|(?<![\w$)\]/-])\[[a-z-]+:[^\]\s]+\])/g },
  { rule: 'opacity modifier', re: new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${COLOR_UTILITY})-(?!(?:xs|sm|base|lg)\\/)[a-z][\\w-]*\\/(?:\\d{1,3}(?![\\w-])|\\[[^\\]\\s]+\\])`, 'g') },
]

/** shadcn/ui's color names. A generated component may use one the theme has no alias for; Tailwind then emits nothing. */
const SHADCN_COLOR = new RegExp(
  `(?<![\\w-])(?:[\\w-]+:)*(?:${COLOR_UTILITY})-((?:sidebar|chart|background|foreground|card|popover|primary|secondary|muted|accent|destructive|input|ring)(?:-[a-z0-9]+)*)(?![\\w-])`,
  'g',
)

/** The names of the color tokens a theme file defines: `--color-fg-muted` gives `fg-muted`. */
export const themeColors = (css) => new Set([...css.matchAll(/--color-([a-z0-9-]+)\s*:/g)].map((m) => m[1]))

/** Whether a path, relative to the repo root, is a generated shadcn/ui component. */
export const isGenerated = (path) => path.split(/[\\/]/).join('/').startsWith('src/components/ui/')

/**
 * Every violation in a file's text, with its line. `generated` narrows the rules to those for shadcn/ui
 * components; with `colors`, the theme's color tokens, it also reports shadcn color names missing from them.
 */
export function violations(text, { generated = false, colors } = {}) {
  const rules = generated ? RULES.filter((r) => r.generated) : RULES
  const out = []
  text.split('\n').forEach((line, i) => {
    for (const { rule, re } of rules) for (const m of line.matchAll(re)) out.push({ line: i + 1, rule, text: m[0] })
    if (generated && colors)
      for (const m of line.matchAll(SHADCN_COLOR)) if (!colors.has(m[1])) out.push({ line: i + 1, rule: 'unknown shadcn color', text: m[0] })
  })
  return out
}
