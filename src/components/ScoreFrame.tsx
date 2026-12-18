import type { ReactNode } from 'react'

/** The paper card notation sits on; also shown while alphaTab loads. */
export function ScoreFrame({ children }: { children: ReactNode }) {
  return <div className="min-h-32 overflow-x-auto rounded-2xl bg-paper p-2 text-paper-fg">{children}</div>
}
