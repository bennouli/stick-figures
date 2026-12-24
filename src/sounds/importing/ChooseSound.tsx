import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { type Instrument, KIT } from '@/exercise/model'
import type { LibrarySound } from '../library/library'
import { playedWith } from '../library/match'
import { HearButton } from './HearButton'
import type { Matching } from './importing'
import { useSearch } from './search'
import { Scrolled, Step, type StepFocus } from './Step'
import type { Hearing } from './useHearing'

/** The value of the choice that gives a drum no sound. An id of a sound is never empty. */
const NONE = ''

interface Props {
  drum: Instrument
  matching: Matching
  hearing: Hearing
  focus: StepFocus
  onChoose: (sound: string | undefined) => void
  onDone: () => void
}

/** Any sound of the library for one drum, or none, the likely ones first (rule I6). Each can be heard before it is chosen. */
export function ChooseSound({ drum, matching: { library, candidates, mapping }, hearing, focus, onChoose, onDone }: Props) {
  const { label } = KIT[drum]
  const likely = new Set(candidates[drum])
  const byId = new Map(library.sounds.map((sound) => [sound.id, sound]))
  const ordered = [...likely].map((id) => byId.get(id)!).concat(library.sounds.filter(({ id }) => !likely.has(id)))
  const { found, isSearching, field, note } = useSearch(ordered, textOf, 'Search all sounds')
  const firstOther = isSearching || likely.size === 0 ? -1 : found.findIndex(({ id }) => !likely.has(id))

  const names = library.sounds.map(({ name }) => name)
  const isTwice = new Set(names.filter((name, index) => names.indexOf(name) !== index))
  const standIn = playedWith({ ...mapping, [drum]: undefined })[drum]

  return (
    <Step title={`Sound for ${label}`} focus={focus}>
      {field}
      <Scrolled>
        <RadioGroup aria-label={`Sound for ${label}`} value={mapping[drum] ?? NONE} onValueChange={(id) => onChoose((id as string) || undefined)} className="flex flex-col gap-0">
          {!isSearching && <SoundRow value={NONE} name="None" detail={standIn ? `${KIT[standIn].label} stands in` : drum === 'kick' || drum === 'snare' ? 'Nothing can stand in for it' : 'Stays silent'} />}
          {found.map((sound, index) => (
            <div key={sound.id} className="contents">
              {index === firstOther && <p className="pt-4 pb-1 text-fg-muted">Other sounds</p>}
              <SoundRow
                value={sound.id}
                name={sound.name}
                detail={hearing.unreadable.has(sound.id) ? 'Cannot be read here' : isTwice.has(sound.name) ? sound.otherNames?.[0] : undefined}
                isUnreadable={hearing.unreadable.has(sound.id)}
              >
                <HearButton label={sound.name} trial={{ sound: sound.id, drum, playedWith: drum }} hearing={hearing} />
              </SoundRow>
            </div>
          ))}
        </RadioGroup>
        {note}
      </Scrolled>
      <DialogFooter className="flex-row justify-end">
        <Button size="touch" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </Step>
  )
}

const textOf = ({ name, otherNames = [] }: LibrarySound) => [name, ...otherNames].join(' ')

/** The whole row can be pressed, but for the button that lets the sound be heard. */
function SoundRow({ value, name, detail, isUnreadable = false, children }: { value: string; name: string; detail?: string; isUnreadable?: boolean; children?: React.ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Label className="min-h-11 min-w-0 flex-1 cursor-pointer gap-3 py-2 leading-snug">
        <RadioGroupItem value={value} />
        <span className="flex min-w-0 flex-col wrap-anywhere">
          {name}
          {detail && <span className={cn('font-normal text-fg-muted', isUnreadable && 'text-danger')}>{detail}</span>}
        </span>
      </Label>
      {children}
    </div>
  )
}
