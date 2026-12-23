import type { Exercise } from '../exercise/model'

/**
 * Stands in for `LazyScore`: alphaTab does not run in jsdom, so the notation is a line that says what
 * was asked for, which exercise at which tempo mark. A test file uses it with
 * `vi.mock('./components/LazyScore', async () => ({ LazyScore: (await import('./test/notation')).NotationLine }))`.
 */
export function NotationLine({ exercise }: { exercise: Exercise }) {
  return <span>{`[notation: ${exercise.title} at ${exercise.tempo.start}]`}</span>
}
