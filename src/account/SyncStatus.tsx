import { ALL_SYNCED, notSentYet, REJECTED, swapsLine } from './texts'
import { neverSent, type Status } from './status'

/**
 * How far the device's changes have reached the account: a line for what is not sent yet and one for the
 * swaps, or that everything is synced when there is neither, and every change that the server refused, with
 * its reason (rules Y14 and Y8).
 */
export function SyncStatus({ unsent, swaps, rejected }: Status) {
  return (
    <div role="status" className="flex flex-col gap-1 text-fg-muted">
      {unsent > 0 && <p>{notSentYet(unsent)}</p>}
      {swaps > 0 && <p>{swapsLine(swaps)}</p>}
      {neverSent({ unsent, swaps }) === 0 && <p>{ALL_SYNCED}</p>}
      {rejected.map(({ name, reason }, at) => (
        // Two of them can have one name.
        <p key={at} className="break-words text-fg">
          {REJECTED[reason](name)}
        </p>
      ))}
    </div>
  )
}
