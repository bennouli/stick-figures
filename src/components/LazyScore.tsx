import { type ComponentProps, lazy, Suspense } from 'react'
import { ScoreFrame } from './ScoreFrame'

// alphaTab is large; load it only when notation is shown.
const Score = lazy(() => import('./Score'))

export function LazyScore(props: ComponentProps<typeof Score>) {
  return (
    <Suspense fallback={<ScoreFrame>Loading notation…</ScoreFrame>}>
      <Score {...props} />
    </Suspense>
  )
}
