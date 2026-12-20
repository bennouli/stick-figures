import { Button } from '../ui/Button'

/** Shown instead of the app when it crashes, e.g. when an update replaced a file that an open tab still needs. */
export function ErrorPage() {
  return (
    <main className="flex h-full flex-col items-start gap-4 page-pad page-pt">
      <h1 className="text-xl font-bold">Something went wrong</h1>
      <p className="text-fg-muted">Reload to get the latest version. Your saved exercises are kept.</p>
      <Button variant="primary" className="min-h-11 px-4 py-2.5 font-semibold" onClick={() => window.location.reload()}>
        Reload
      </Button>
    </main>
  )
}
