/**
 * Rules for lint:tokens — colors come from the semantic tokens in src/styles/theme.css and nowhere else.
 * Fails on hex and rgb()/hsl()/oklch() colors, palette color utilities, arbitrary-value brackets in
 * class names and color opacity modifiers, in src/**\/*.{ts,tsx,css} except theme.css.
 * Tailwind's default palette stays loaded, so a palette class would otherwise work silently.
 */
const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white'
const COLOR_UTILITY = 'bg|text|border|border-[trblxyse]|ring|ring-offset|outline|fill|stroke|from|via|to|decoration|divide|shadow|caret|accent|placeholder|inset-shadow|inset-ring'

const RULES = [
  { rule: 'hex color', re: /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g },
  { rule: 'color function', re: /\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/g },
  { rule: 'palette color', re: new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${COLOR_UTILITY})-(?:${PALETTE})(?:-\\d{2,3})?(?![\\w-])`, 'g') },
  { rule: 'arbitrary value', re: /(?<![\w$.\]])(?:[a-z][\w:-]*-(?:\[[^\]\s]+\]|\(--[^)\s]+\))|(?<![\w$)\]/-])\[[a-z-]+:[^\]\s]+\])/g },
  { rule: 'opacity modifier', re: new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${COLOR_UTILITY})-(?!(?:xs|sm|base|lg)\\/)[a-z][\\w-]*\\/(?:\\d{1,3}(?![\\w-])|\\[[^\\]\\s]+\\])`, 'g') },
]

/** Every violation in a file's text, with its line. */
export function violations(text) {
  const out = []
  text.split('\n').forEach((line, i) => {
    for (const { rule, re } of RULES) for (const m of line.matchAll(re)) out.push({ line: i + 1, rule, text: m[0] })
  })
  return out
}
