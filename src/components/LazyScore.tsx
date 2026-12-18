import { type ComponentProps, lazy, Suspense } from 'react'

// alphaTab is large; load it only when notation is shown.
const Score = lazy(() => import('./Score'))

export function LazyScore(props: ComponentProps<typeof Score>) {
  return (
    <Suspense fallback={<div className="score">Loading notation…</div>}>
      <Score {...props} />
    </Suspense>
  )
}
