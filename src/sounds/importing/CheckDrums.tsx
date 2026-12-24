import { cn } from 'cn'
import { ChevronRightIcon } from 'lucide-react'
import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { type Instrument, KIT } from '@/exercise/model'
import { missingFrom, playedWith } from '../library/match'
import { HearButton } from './HearButton'
import { idOf } from './idOf'
import type { Matching } from './importing'
import { Problem, Scrolled, Step, type StepFocus } from './Step'
import type { Hearing } from './useHearing'

const DRUMS = Object.keys(KIT) as Instrument[]

interface Props {
  matching: Matching
  problem?: string
  hearing: Hearing
  focus: StepFocus
  onRename: (name: string) => void
  /** The user wants another sound for this drum. */
  onPick: (drum: Instrument) => void
  /** Back to the choice of a program, when there is one. */
  onBack?: () => void
  onCancel: () => void
  onFinish: () => void
}

/** Every drum with the sound that was found for it, to be heard and corrected before anything is stored (rule I6). */
export function CheckDrums({ matching, problem, hearing, focus, onRename, onPick, onBack, onCancel, onFinish }: Props) {
  const { library, mapping, name } = matching
  const names = new Map(library.sounds.map((sound) => [sound.id, sound.name]))
  const heardWith = playedWith(mapping)
  const missing = missingFrom(mapping)
  const nameId = useId()
  const reasonId = useId()

  return (
    <Step title="Check the drums" description="This is what was found for each drum. Tap a drum to give it another sound." focus={problem ? undefined : focus}>
      {problem && <Problem focus={focus}>{problem}</Problem>}
      <Scrolled>
        <div className="flex flex-col gap-2 pt-1 pb-3">
          <Label htmlFor={nameId}>Name</Label>
          <Input id={nameId} value={name} placeholder="Imported sounds" autoComplete="off" onChange={(event) => onRename(event.target.value)} className="h-11" />
        </div>
        <ul aria-label="Drums" className="lg:grid lg:grid-cols-2 lg:gap-x-8">
          {DRUMS.map((drum) => {
            const { label } = KIT[drum]
            const source = heardWith[drum]
            const own = mapping[drum]
            const sound = source ? mapping[source] : undefined
            const isUnreadable = own !== undefined && hearing.unreadable.has(own)
            return (
              <li key={drum} className="flex items-center gap-1 border-t">
                <Button id={idOf(drum)} variant="ghost" className="-ml-2.5 h-auto min-h-14 min-w-0 flex-1 justify-between py-2 text-left whitespace-normal" onClick={() => onPick(drum)}>
                  <span className="flex min-w-0 flex-col gap-0.5 leading-snug">
                    <span>{label}</span>
                    <span className={cn('font-normal wrap-anywhere text-fg-muted', (missing.includes(drum) || isUnreadable) && 'text-danger')}>
                      {own !== undefined ? names.get(own) : source ? `None, ${KIT[source].label} stands in` : missing.includes(drum) ? 'Needs a sound' : 'None, stays silent'}
                      {isUnreadable && ' cannot be read here'}
                    </span>
                  </span>
                  <ChevronRightIcon aria-hidden className="text-fg-muted" />
                </Button>
                <HearButton label={label} trial={source && sound !== undefined ? { sound, drum, playedWith: source } : undefined} hearing={hearing} />
              </li>
            )
          })}
        </ul>
      </Scrolled>
      <DialogFooter className="flex-col sm:flex-col">
        {missing.length > 0 && (
          <p id={reasonId}>
            Give the {missing.map((drum) => KIT[drum].label.toLowerCase()).join(' and the ')} a sound to go on. Nothing can stand in for {missing.length > 1 ? 'them' : 'it'}.
          </p>
        )}
        <div className="flex justify-end gap-2">
          {onBack && (
            <Button variant="ghost" size="touch" className="mr-auto" onClick={onBack}>
              Back
            </Button>
          )}
          <Button variant="outline" size="touch" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="touch" disabled={missing.length > 0} focusableWhenDisabled aria-describedby={missing.length > 0 ? reasonId : undefined} className="aria-disabled:opacity-50" onClick={onFinish}>
            Import
          </Button>
        </div>
      </DialogFooter>
    </Step>
  )
}
