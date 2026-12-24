import { APP_NAME } from '../appName'
import { ReloadButton } from '../components/ReloadButton'

/**
 * Says that nothing is saved in this tab any more, as a newer version of the app has the database, until the
 * user reloads it (rule D8). It is no notice: it stays, so it has a place of its own in the page, above everything
 * else, and covers nothing. Put it first into the app shell.
 */
export function OutdatedBar() {
  return (
    <div role="alert" className="flex shrink-0 items-center justify-between gap-4 border-b border-border bg-surface page-px page-pt pb-4 text-sm takes-inset-top">
      <p className="text-balance">A newer version of {APP_NAME} is open in another tab. Nothing is saved in this tab any more. Reload to go on.</p>
      <ReloadButton />
    </div>
  )
}
