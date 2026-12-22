import { describe, expect, it } from 'vitest'
import { themeColors, violations } from './tokenRules.mjs'

const rules = (text: string) => violations(text).map((v: { rule: string }) => v.rule)

describe('lint:tokens', () => {
  it('passes token utilities, runtime geometry and ordinary code', () => {
    const ok = [
      `<div className="bg-paper text-paper-fg ring-2 ring-paper-danger" style={{ left: m.x }} />`,
      `const beat = voices[1][i]; const half = w-1; const id = 'header-actions'`,
      `className="-translate-x-1/2 left-1/2 w-px"`,
      `className="text-sm/6 text-2xl/8"`,
      'const hex = `#${parts.join("")}`',
    ]
    for (const line of ok) expect(rules(line)).toEqual([])
  })

  it('fails on hex and functional colors', () => {
    expect(rules(`background: #fbfaf7;`)).toEqual(['hex color'])
    expect(rules(`color: '#000'`)).toEqual(['hex color'])
    expect(rules(`box-shadow: 0 0 0 2px rgba(239, 91, 91, 0.7)`)).toEqual(['color function'])
    expect(rules(`x = 'hsl(0 0% 0%)'; y = "oklch(0.7 0.1 30)"; z = rgb(0,0,0)`)).toEqual(['color function', 'color function', 'color function'])
  })

  it('fails on palette color utilities', () => {
    expect(rules(`className="bg-zinc-900 text-white"`)).toEqual(['palette color', 'palette color'])
    expect(rules(`className="ring-red-400 from-black"`)).toEqual(['palette color', 'palette color'])
    expect(rules(`className="border-t-amber-400 hover:border-x-white"`)).toEqual(['palette color', 'palette color'])
  })

  it('fails on arbitrary values in class names', () => {
    expect(rules(`className="w-[37px] text-[0.8rem]"`)).toEqual(['arbitrary value', 'arbitrary value'])
    expect(rules(`className={clsx('bg-[#fff]')}`)).toContain('arbitrary value')
    expect(rules(`className="bg-(--x) [color:red]"`)).toEqual(['arbitrary value', 'arbitrary value'])
  })

  it('fails on color opacity modifiers', () => {
    expect(rules(`className="bg-brand/20 text-fg/50"`)).toEqual(['opacity modifier', 'opacity modifier'])
    expect(rules(`className="bg-brand/[0.2] border-t-brand/30"`)).toEqual(['opacity modifier', 'opacity modifier'])
  })

  describe('in generated shadcn components', () => {
    const generated = (text: string) => violations(text, { generated: true }).map((v: { rule: string }) => v.rule)

    it('passes arbitrary values and opacity modifiers', () => {
      expect(generated(`"rounded-[min(var(--radius-md),10px)] ring-ring/50 bg-input/30 [&_svg]:size-4"`)).toEqual([])
      expect(generated(`"hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]"`)).toEqual([])
    })

    it('still fails on colors from outside the tokens', () => {
      expect(generated(`"bg-black/10 text-zinc-400"`)).toEqual(['palette color', 'palette color'])
      expect(generated(`"bg-[#fff]"`)).toEqual(['hex color'])
      expect(generated(`"bg-[oklch(0.7_0.1_30)]"`)).toEqual(['color function'])
    })
  })

  describe('shadcn color names without a token', () => {
    const colors = themeColors('@theme static {\n  --color-primary: var(--color-brand);\n  --color-primary-foreground: red;\n  --color-ring: blue;\n}')
    const unknown = (text: string) => violations(text, { generated: true, colors }).map((v: { rule: string; text: string }) => `${v.rule}: ${v.text}`)

    it('reads the color tokens a theme defines', () => {
      expect([...colors]).toEqual(['primary', 'primary-foreground', 'ring'])
    })

    it('passes names the theme defines, and classes that are not colors', () => {
      expect(unknown(`"bg-primary/80 text-primary-foreground focus-visible:ring-ring/50 ring-3 border-transparent text-sm bg-clip-padding"`)).toEqual([])
    })

    it('fails on names the theme lacks', () => {
      expect(unknown(`"bg-sidebar hover:text-sidebar-accent-foreground fill-chart-1 border-input/50"`)).toEqual([
        'unknown shadcn color: bg-sidebar',
        'unknown shadcn color: hover:text-sidebar-accent-foreground',
        'unknown shadcn color: fill-chart-1',
        'unknown shadcn color: border-input',
      ])
    })

    it('is not checked without a theme', () => {
      expect(violations(`"bg-sidebar"`, { generated: true })).toEqual([])
    })
  })

  it('reports the line of each violation', () => {
    expect(violations('ok\nok\n  color: #fff;')).toEqual([{ line: 3, rule: 'hex color', text: '#fff' }])
  })
})
