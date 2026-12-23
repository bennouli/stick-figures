import { type ComponentProps, lazy, Suspense } from 'react'
import { ScoreLoading } from './ScoreFrame'

// alphaTab is large; load it only when notation is shown.
const Score = lazy(() => import('./Score'))

export function LazyScore(props: ComponentProps<typeof Score>) {
  return (
    <Suspense fallback={<ScoreLoading />}>
      <Score {...props} />
    </Suspense>
  )
}
