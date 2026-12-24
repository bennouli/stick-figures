import { ChevronRightIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import type { Program } from '../library/readers'
import type { Choice } from './importing'
import { useSearch } from './search'
import { Problem, Scrolled, Step, type StepFocus } from './Step'

interface Props {
  among: Choice
  problem?: string
  focus: StepFocus
  onChoose: (program: Program) => void
  onCancel: () => void
}

/** The choice of one of a library's programs, the likeliest first (rule I2). */
export function ChooseProgram({ among: { name, programs }, problem, focus, onChoose, onCancel }: Props) {
  const { found, field, note } = useSearch(programs, (program) => program.name, 'Search')
  return (
    <Step title="Which sounds?" description={`“${name}” has ${programs.length} sets of sounds in it. You import one at a time.`} focus={problem ? undefined : focus}>
      {problem && <Problem focus={focus}>{problem}</Problem>}
      {field}
      <Scrolled>
        <ul>
          {found.map((program, index) => (
            <li key={index} className="flex border-b last:border-b-0">
              <Button variant="ghost" className="-mx-2.5 h-auto min-h-11 min-w-0 flex-1 justify-between py-2 text-left whitespace-normal" onClick={() => onChoose(program)}>
                <span className="min-w-0 wrap-anywhere">{program.name || name}</span>
                <ChevronRightIcon aria-hidden className="text-fg-muted" />
              </Button>
            </li>
          ))}
        </ul>
        {note}
      </Scrolled>
      <DialogFooter className="flex-row justify-end">
        <Button variant="outline" size="touch" onClick={onCancel}>
          Cancel
        </Button>
      </DialogFooter>
    </Step>
  )
}
