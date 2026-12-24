import type { RefObject } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { BUILT_IN } from './builtIn'
import type { SoundSet } from './model'
import { chooseSoundSet, useChosenSoundSet } from './store/chosen'
import { useSoundSets } from './store/useSoundSets'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** What has the focus after it was closed. */
  finalFocus?: RefObject<HTMLElement | null>
}

/** The sound sets of this device, the built-in one first (rule I1). The one that is chosen here is used from the next Play on. */
export function SoundsDialog({ open, onOpenChange, finalFocus }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent finalFocus={finalFocus} className="flex flex-col" style={{ maxHeight: 'calc(100% - 2rem)' }}>
        <DialogHeader>
          <DialogTitle>Sounds</DialogTitle>
          <DialogDescription>What the drums are played with, from the next Play on.</DialogDescription>
        </DialogHeader>
        <SoundSetList />
      </DialogContent>
    </Dialog>
  )
}

function SoundSetList() {
  const imported = useSoundSets()
  const chosen = useChosenSoundSet()
  return (
    // Not chosen yet, while the sets are being read: null and not undefined, so that it does not choose by itself.
    <RadioGroup aria-label="Sound set" value={chosen?.id ?? null} onValueChange={(id) => chooseSoundSet(id as string)} className="-mx-4 flex min-h-0 w-auto flex-col gap-0 overflow-y-auto px-4">
      <SoundSetRow set={BUILT_IN} note="Built in" />
      {imported?.map((set) => <SoundSetRow key={set.id} set={set} />)}
    </RadioGroup>
  )
}

/** A sound set to choose. The whole row can be pressed. */
function SoundSetRow({ set: { id, name }, note }: { set: Pick<SoundSet, 'id' | 'name'>; note?: string }) {
  return (
    <Label className="min-h-11 shrink-0 cursor-pointer gap-3 py-2 leading-snug">
      <RadioGroupItem value={id} />
      <span className="min-w-0 wrap-anywhere">{name}</span>
      {note && <span className="ml-auto shrink-0 font-normal text-fg-muted">{note}</span>}
    </Label>
  )
}
