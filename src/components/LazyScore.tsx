import { type ComponentProps, lazy, Suspense, useState } from 'react'
import { ScoreLoading } from './ScoreFrame'
import { loadedScore, loadScore } from './scoreCode'

// alphaTab is large; load it only when notation is shown.
const LoadingScore = lazy(loadScore)

export function LazyScore(props: ComponentProps<typeof LoadingScore>) {
  // Decided once for a score: changing between the two would put it on the page anew, and draw it again.
  const [Score] = useState(loadedScore)
  if (Score) return <Score {...props} />
  return (
    <Suspense fallback={<ScoreLoading />}>
      <LoadingScore {...props} />
    </Suspense>
  )
}
