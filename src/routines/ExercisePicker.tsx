import { PlusIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import type { Exercise } from '../exercise/model'
import { ExerciseThumbnail } from './ExerciseThumbnail'
import type { Routine } from './model'

/** The width of a tile's notation. */
const THUMBNAIL = 208
/** The least width of a column: a tile's notation and the tile's padding around it. */
const COLUMN = THUMBNAIL + 16

interface Props {
  /** The routine being added to. */
  routine: Routine
  builtIn: Exercise[]
  own: Exercise[]
  /** Called on every tap of an exercise, so twice for an exercise tapped twice. */
  onAdd: (exercise: Exercise) => void
}

/** "Add exercises" and the dialog it opens: every exercise by its notation, to tap into the routine. */
export function ExercisePicker({ routine, builtIn, own, onAdd }: Props) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="secondary" className="self-start" />}>
        <PlusIcon aria-hidden />
        Add exercises
      </DialogTrigger>
      {/* Room for three columns, and never past the screen's edges: the grid scrolls, Done stays in reach. */}
      <DialogContent className="flex flex-col" style={{ maxWidth: 'min(48rem, calc(100% - 2rem))', maxHeight: 'calc(100% - 2rem)' }}>
        <DialogHeader>
          <DialogTitle>Add to {routine.name.trim() || 'routine'}</DialogTitle>
        </DialogHeader>
        <Offer builtIn={builtIn} own={own} onAdd={onAdd} />
        <DialogFooter>
          <DialogClose render={<Button />}>Done</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** What the open dialog offers. It counts the taps of this visit and forgets them when the dialog closes. */
function Offer({ builtIn, own, onAdd }: Pick<Props, 'builtIn' | 'own' | 'onAdd'>) {
  const [added, setAdded] = useState<Record<string, number>>({})
  const add = (exercise: Exercise) => {
    onAdd(exercise)
    setAdded((counts) => ({ ...counts, [exercise.id]: (counts[exercise.id] ?? 0) + 1 }))
  }
  return (
    <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
      <Group heading="Built-in" exercises={builtIn} added={added} onAdd={add} />
      <Group heading="Mine" exercises={own} added={added} onAdd={add} />
    </div>
  )
}

interface GroupProps {
  heading: string
  exercises: Exercise[]
  added: Record<string, number>
  onAdd: (exercise: Exercise) => void
}

/**
 * The exercises under one heading as a masonry grid: columns of tiles, each as tall as its notation.
 * CSS columns fill top to bottom, column by column, so the order on screen, the reading order and the
 * tab order are all the order of the list.
 */
function Group({ heading, exercises, added, onAdd }: GroupProps) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-xs tracking-widest text-fg-muted uppercase">
        {heading}
      </h3>
      {exercises.length === 0 && <p className="text-fg-muted">Nothing yet.</p>}
      {/* As many columns as fit a tile each. */}
      <div className="gap-3" style={{ columnWidth: COLUMN }}>
        {exercises.map((exercise) => (
          <Button key={exercise.id} variant="secondary" className="mb-3 flex h-auto w-full break-inside-avoid flex-col gap-1 p-2 whitespace-normal" onClick={() => onAdd(exercise)}>
            <ExerciseThumbnail exercise={exercise} width={THUMBNAIL} />
            <span className="font-semibold">{exercise.title}</span>
            <span className="text-xs font-normal text-fg-muted">{added[exercise.id] ? `Added ×${added[exercise.id]}` : 'Tap to add'}</span>
          </Button>
        ))}
      </div>
    </section>
  )
}
