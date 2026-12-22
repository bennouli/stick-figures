// PROTOTYPE switcher: a floating bar to flip between variants. Not part of the design.
import { useEffect } from 'react'
import { useSearchParams } from 'react-router'

export function PrototypeSwitcher({ variants, current }: { variants: Record<string, string>; current: string }) {
  const [params, setParams] = useSearchParams()
  const keys = Object.keys(variants)
  const go = (delta: number) => {
    const next = keys[(keys.indexOf(current) + delta + keys.length) % keys.length]
    setParams({ ...Object.fromEntries(params), variant: next }, { replace: true })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement
      if (el instanceof HTMLElement && (el.matches('input, textarea, select') || el.isContentEditable)) return
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!import.meta.env.DEV) return null
  const arrow = 'min-h-11 min-w-11 cursor-pointer rounded-full text-lg font-bold'
  return (
    <div className="fixed right-4 bottom-4 z-40 flex items-center gap-2 rounded-full bg-fg px-2 py-1 text-bg shadow-lg">
      <button type="button" aria-label="Previous variant" className={arrow} onClick={() => go(-1)}>
        ←
      </button>
      <span className="px-2 text-sm font-semibold whitespace-nowrap">
        {current} · {variants[current]}
      </span>
      <button type="button" aria-label="Next variant" className={arrow} onClick={() => go(1)}>
        →
      </button>
    </div>
  )
}
