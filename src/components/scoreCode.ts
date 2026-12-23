type ScoreModule = typeof import('./Score')

let loading: Promise<ScoreModule> | undefined
let loaded: ScoreModule | undefined

/**
 * Loads the score's code, and alphaTab with it, once. A score loads it itself when it is shown. Where it
 * is loaded ahead of the first score, that score is shown with no loading line: React keeps a Suspense
 * fallback it has put up for 300 ms at least, however soon the code arrives.
 *
 * A loading that failed is not kept: the next call loads again.
 */
export function loadScore(): Promise<ScoreModule> {
  return (loading ??= import('./Score').then(
    (module) => (loaded = module),
    (error: unknown) => {
      loading = undefined
      throw error
    },
  ))
}

/** The score, once its code is loaded. */
export const loadedScore = () => loaded?.default
