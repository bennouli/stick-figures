import { Trash2Icon } from 'lucide-react'
import { useRef, useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { BUILT_IN } from './builtIn'
import type { SoundSet } from './model'
import { chooseSoundSet, useChosenSoundSet } from './store/chosen'
import { soundSetStore } from './store/soundSetStore'
import { useSoundSets } from './store/useSoundSets'

type Named = Pick<SoundSet, 'id' | 'name'>

/** The sound sets to choose from. Each but the built-in one can be removed. */
export function SoundSetList() {
  const imported = useSoundSets()
  const chosen = useChosenSoundSet()
  const list = useRef<HTMLDivElement>(null)
  // Kept after the answer, so that the texts stay while the question closes.
  const [asked, setAsked] = useState<Named>()
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      {/* Not chosen yet, while the sets are being read: null and not undefined, so that it does not choose by itself. */}
      <RadioGroup
        ref={list}
        aria-label="Sound set"
        value={chosen?.id ?? null}
        onValueChange={(id) => chooseSoundSet(id as string)}
        className="-mx-4 flex min-h-11 w-auto flex-col gap-0 overflow-y-auto overscroll-contain px-4"
      >
        <SoundSetRow set={BUILT_IN} />
        {imported?.map((set) => (
          <SoundSetRow
            key={set.id}
            set={set}
            onRemove={() => {
              setAsked(set)
              setIsOpen(true)
            }}
          />
        ))}
      </RadioGroup>
      {asked && (
        <RemoveQuestion
          key={asked.id}
          set={asked}
          isChosen={chosen?.id === asked.id}
          open={isOpen}
          onClose={() => setIsOpen(false)}
          // The button that was pressed is gone with the set.
          focusAfter={() => list.current?.querySelector<HTMLElement>('[role=radio][aria-checked=true]') ?? true}
        />
      )}
    </>
  )
}

/** A sound set to choose. The whole row can be pressed, but for the button that removes the set. */
function SoundSetRow({ set, onRemove }: { set: Named; onRemove?: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Label className="min-h-11 min-w-0 flex-1 cursor-pointer gap-3 py-2 leading-snug">
        <RadioGroupItem value={set.id} />
        <span className="min-w-0 wrap-anywhere">{set.name}</span>
        {!onRemove && <span className="ml-auto shrink-0 font-normal text-fg-muted">Built in</span>}
      </Label>
      {onRemove && (
        <Button variant="ghost" size="icon" aria-label={`Remove ${set.name}`} title="Remove" className="-mr-3 size-11 text-fg-muted" onClick={onRemove}>
          <Trash2Icon aria-hidden className="size-5" />
        </Button>
      )}
    </div>
  )
}

interface Question {
  set: Named
  isChosen: boolean
  open: boolean
  onClose: () => void
  focusAfter: () => HTMLElement | true
}

/** Asks before a set goes: it can only be had again by importing the library once more (rule K3). */
function RemoveQuestion({ set, isChosen, open, onClose, focusAfter }: Question) {
  const [isRemoved, setIsRemoved] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)

  const remove = async () => {
    try {
      await soundSetStore().remove(set.id)
    } catch (reason) {
      console.error(reason)
      return setHasFailed(true)
    }
    if (isChosen) chooseSoundSet(BUILT_IN.id)
    setIsRemoved(true)
    onClose()
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialogContent finalFocus={() => (isRemoved ? focusAfter() : true)}>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Remove “{set.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            {hasFailed
              ? 'The sounds could not be removed. Try again.'
              : `Its sounds are deleted from this device. To have them again you import the library again.${isChosen ? ` The drums are then played with ${BUILT_IN.name}.` : ''}`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel size="touch">Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" size="touch" onClick={() => void remove()}>
            Remove
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
