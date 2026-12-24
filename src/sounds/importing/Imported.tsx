import type { RefObject } from 'react'
import { shownName } from '../archive/files'
import type { Importing } from './importing'
import type { StepFocus } from './Step'

/** More names than that nobody reads. */
const MOST_NAMES = 100

/** What came of an import: that the set is chosen, how long it stays, and which files were left out (rule I10). */
export function Imported({ set, ended, unreadable, focus }: Omit<Extract<Importing, { step: 'done' }>, 'step'> & { focus: StepFocus }) {
  const more = unreadable.length - MOST_NAMES
  return (
    <div ref={focus as RefObject<HTMLDivElement | null>} tabIndex={-1} role="status" className="flex shrink-0 flex-col gap-2 rounded-md bg-surface-raised px-3 py-2 outline-none">
      <p className="wrap-anywhere">“{set.name}” is imported and is used from the next Play on.</p>
      {ended === 'memory' && <p>This browser does not let the app store it, so it is gone when you close the app.</p>}
      {unreadable.length > 0 && (
        <>
          <p>{unreadable.length === 1 ? '1 file could not be read here and was left out:' : `${unreadable.length} files could not be read here and were left out:`}</p>
          <ul aria-label="Files that were left out" tabIndex={0} className="max-h-24 overflow-y-auto rounded-sm text-fg-muted outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
            {unreadable.slice(0, MOST_NAMES).map((name) => (
              <li key={name} className="wrap-anywhere">
                {shownName(name)}
              </li>
            ))}
            {more > 0 && <li>and {more} more</li>}
          </ul>
        </>
      )}
    </div>
  )
}
