import { Button } from '@/components/ui/button'

/** Loads the page again: what a tab that is outdated needs before it stores anything (rule D8). */
export function ReloadButton({ className }: { className?: string }) {
  return (
    <Button size="touch" className={className} onClick={() => window.location.reload()}>
      Reload
    </Button>
  )
}
