import { LoaderCircleIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { Step, type StepFocus } from './Step'

interface Props {
  name: string
  focus: StepFocus
  onCancel: () => void
}

function CancelFooter({ onCancel }: Pick<Props, 'onCancel'>) {
  return (
    <DialogFooter className="flex-row justify-end">
      <Button variant="outline" size="touch" onClick={onCancel}>
        Cancel
      </Button>
    </DialogFooter>
  )
}

/** While the files are read. How long that takes is not known. */
export function Reading({ name, focus, onCancel }: Props) {
  return (
    <Step title={`Reading “${name}”`} focus={focus}>
      <p className="flex items-center gap-3 text-fg-muted">
        <LoaderCircleIcon aria-hidden className="size-5 shrink-0 animate-spin" />
        A large library can take a moment.
      </p>
      <CancelFooter onCancel={onCancel} />
    </Step>
  )
}

/** While the sound set is made and stored (rule I8). */
export function Making({ name, takes, focus, onCancel }: Props & { takes?: { done: number; of: number } }) {
  return (
    <Step title={`Importing “${name}”`} description="You can close this and go on. The import continues as long as the app is open, and a notice tells you when it is done." focus={focus}>
      <div className="flex flex-col gap-2">
        <Progress aria-label="Import" value={takes ? (100 * takes.done) / takes.of : 0} />
        <p className="text-fg-muted tabular-nums">{takes ? `${takes.done} of ${takes.of} samples` : 'Getting ready. If another tab is importing, this one waits for it.'}</p>
      </div>
      <CancelFooter onCancel={onCancel} />
    </Step>
  )
}
