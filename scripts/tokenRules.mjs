/**
 * Rules for lint:tokens — colors come from the semantic tokens in src/styles/theme.css and nowhere else.
 * Fails on hex and rgb()/hsl()/oklch() colors, palette color utilities, arbitrary-value brackets in
 * class names and color opacity modifiers, in src/**\/*.{ts,tsx,css} except theme.css.
 * Tailwind's default palette stays loaded, so a palette class would otherwise work silently.
 * The shadcn/ui components in src/components/ui are generated and keep shadcn's own class names: only the
 * rules on where a color comes from apply there, not those on arbitrary values and opacity modifiers.
 * shadcn's color names must each have an alias in theme.css, and stay out of app code.
 */
const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white'
const COLOR_UTILITY = 'bg|text|border|border-[trblxyse]|ring|ring-offset|outline|fill|stroke|from|via|to|decoration|divide|shadow|caret|accent|placeholder|inset-shadow|inset-ring'

const RULES = [
  { rule: 'hex color', inGenerated: true, re: /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g },
  { rule: 'color function', inGenerated: true, re: /\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/g },
  { rule: 'palette color', inGenerated: true, re: new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${COLOR_UTILITY})-(?:${PALETTE})(?:-\\d{2,3})?(?![\\w-])`, 'g') },
  { rule: 'arbitrary value', re: /(?<![\w$.\]])(?:[a-z][\w:-]*-(?:\[[^\]\s]+\]|\(--[^)\s]+\))|(?<![\w$)\]/-])\[[a-z-]+:[^\]\s]+\])/g },
  { rule: 'opacity modifier', re: new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${COLOR_UTILITY})-(?!(?:xs|sm|base|lg)\\/)[a-z][\\w-]*\\/(?:\\d{1,3}(?![\\w-])|\\[[^\\]\\s]+\\])`, 'g') },
]

/** shadcn/ui's color names. They are aliases in theme.css, for the generated components; app code uses the app's names. */
const SHADCN_NAME = '(?:sidebar|chart|background|foreground|card|popover|primary|secondary|muted|accent|destructive|input|ring)(?:-[a-z0-9]+)*'
const SHADCN_COLOR = new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${COLOR_UTILITY})-(${SHADCN_NAME})(?![\\w-])`, 'g')
/** A shadcn color read as a plain variable: `var(--secondary)` or `text-(--chart-1)`. */
const SHADCN_VARIABLE = new RegExp(`\\(--(${SHADCN_NAME})(?![\\w-])`, 'g')

/** The names of the variables a theme file defines, without the dashes: `--color-fg-muted` gives `color-fg-muted`. */
export const themeTokens = (css) => new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/--([a-z0-9-]+)\s*:/g)].map((m) => m[1]))

/** Whether a path, relative to the repo root, is a generated shadcn/ui component. Tests beside them are hand-written. */
export const isGenerated = (path) => {
  const file = path.split(/[\\/]/).join('/')
  return file.startsWith('src/components/ui/') && !/\.test\.tsx?$/.test(file)
}

/**
 * Every violation in a file's text, with its line. `generated` narrows the rules to those for shadcn/ui
 * components. With `tokens`, the theme's variables, shadcn's color names are checked too: a generated
 * component may use only those the theme defines (Tailwind emits nothing for the others), app code none.
 */
export function violations(text, { generated = false, tokens } = {}) {
  const rules = generated ? RULES.filter((r) => r.inGenerated) : RULES
  const out = []
  text.split('\n').forEach((line, i) => {
    const add = (rule, text) => out.push({ line: i + 1, rule, text })
    for (const { rule, re } of rules) for (const m of line.matchAll(re)) add(rule, m[0])
    if (!tokens) return
    for (const m of line.matchAll(SHADCN_COLOR)) {
      if (!generated) add('shadcn color name', m[0])
      else if (!tokens.has(`color-${m[1]}`)) add('unknown shadcn color', m[0])
    }
    if (generated) for (const m of line.matchAll(SHADCN_VARIABLE)) if (!tokens.has(m[1])) add('unknown shadcn variable', `--${m[1]}`)
  })
  return out
}
