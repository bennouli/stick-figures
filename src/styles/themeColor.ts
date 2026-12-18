/**
 * Reads a semantic color token (`paper-fg` → `--color-paper-fg`) as `#rrggbb`,
 * for libraries that take colors in JS. Tailwind's palette is oklch, which
 * alphaTab cannot parse, so the color is painted on a 1×1 canvas and read back.
 */
export function themeColor(token: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--color-${token}`).trim()
  if (!value) throw new Error(`Unknown theme color token: ${token}`)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = value
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
