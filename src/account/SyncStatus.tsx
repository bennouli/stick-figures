import { ALL_SYNCED, notSentYet, REJECTED, swapsLine } from './texts'
import type { Status } from './status'

/**
 * How far the device's changes have reached the account: one line, a second one when there are swaps, and
 * every change that the server refused, with its reason (rules Y14 and Y8).
 */
export function SyncStatus({ unsent, swaps, rejected }: Status) {
  return (
    <div role="status" className="flex flex-col gap-1 text-fg-muted">
      <p>{unsent > 0 ? notSentYet(unsent) : ALL_SYNCED}</p>
      {swaps > 0 && <p>{swapsLine(swaps)}</p>}
      {rejected.map(({ name, reason }, at) => (
        // Two of them can have one name.
        <p key={at} className="break-words text-fg">
          {REJECTED[reason](name)}
        </p>
      ))}
    </div>
  )
}
